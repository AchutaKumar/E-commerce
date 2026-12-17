import json
import logging
import secrets
import threading
from datetime import timedelta
from email.utils import parseaddr
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.models import User
from django.contrib.auth.tokens import PasswordResetTokenGenerator, default_token_generator
from django.core.mail import send_mail
from django.db import transaction
from django.db.models import F
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.html import escape
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode

from .models import (
    Order,
    OrderNotification,
    OrderStatusHistory,
    Product,
    SellerNotification,
    UserProfile,
)

logger = logging.getLogger(__name__)
_email_error_tls = threading.local()


def _set_last_email_error(msg=''):
    _email_error_tls.message = msg


def get_last_email_error():
    return getattr(_email_error_tls, 'message', '')

DEFAULT_STATUS_MESSAGES = {
    Order.STATUS_PENDING: 'Your order has been received and confirmed.',
    Order.STATUS_PROCESSING: 'Your items are being packed and prepared for dispatch.',
    Order.STATUS_SHIPPED: 'Your package has been handed over to the carrier.',
    Order.STATUS_OUT_FOR_DELIVERY: 'Your package is out for delivery with a local courier.',
    Order.STATUS_DELIVERED: 'Your package has been delivered. Enjoy your purchase!',
    Order.STATUS_CANCELLED: 'This order has been cancelled.',
}

STATUS_LABELS = dict(Order.STATUS_CHOICES)


def create_status_event_and_notify(order, status, note='', location=''):
    label = STATUS_LABELS.get(status, status.title())
    resolved_note = note.strip() if note else DEFAULT_STATUS_MESSAGES.get(status, '')

    OrderStatusHistory.objects.create(
        order=order,
        status=status,
        note=resolved_note,
        location=location.strip() if location else '',
    )

    if order.user_id:
        title = f'Order #{order.pk}: {label}'
        details = [resolved_note]
        if location:
            details.append(f'Location: {location.strip()}')
        if order.tracking_number:
            details.append(f'Tracking: {order.tracking_number}')
        message = ' · '.join(part for part in details if part)

        OrderNotification.objects.create(
            user=order.user,
            order=order,
            status=status,
            title=title,
            message=message,
        )

        if order.user.email and getattr(settings, 'EMAIL_HOST', ''):
            send_mail(
                subject=f'LoyalKart {title}',
                message=message,
                from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'support@loyalkart.com'),
                recipient_list=[order.user.email],
                fail_silently=True,
            )


def update_order_status(order, new_status, note='', location='', carrier=None, estimated_delivery=None):
    previous_status = order.status
    order.status = new_status
    update_fields = ['status', 'updated_at']
    if carrier is not None and carrier.strip():
        order.carrier = carrier.strip()
        update_fields.append('carrier')
    if estimated_delivery is not None:
        order.estimated_delivery = estimated_delivery
        update_fields.append('estimated_delivery')

    order._skip_status_signal = True
    try:
        order.save(update_fields=update_fields)
    finally:
        order._skip_status_signal = False

    if previous_status != Order.STATUS_CANCELLED and new_status == Order.STATUS_CANCELLED:
        for order_item in order.item.all():
            Product.objects.filter(pk=order_item.product_id).update(
                stock=F('stock') + order_item.quantity
            )

    create_status_event_and_notify(order, new_status, note=note, location=location)
    return order


def ensure_order_tracking(order):
    """Ensure legacy/uninitialized orders have a tracking number and initial status history."""
    changed = False
    if not order.tracking_number or not order.carrier:
        order._skip_status_signal = True
        update_fields = ['updated_at']
        if not order.tracking_number:
            update_fields.append('tracking_number')
        if not order.carrier:
            order.carrier = 'LoyalKart Express'
            update_fields.append('carrier')
        try:
            order.save(update_fields=update_fields)
        finally:
            order._skip_status_signal = False
        changed = True

    if not order.status_history.exists():
        create_status_event_and_notify(
            order,
            order.status or Order.STATUS_PENDING,
            note=DEFAULT_STATUS_MESSAGES.get(order.status, DEFAULT_STATUS_MESSAGES[Order.STATUS_PENDING]),
        )
        changed = True

    return changed


class EmailVerificationTokenGenerator(PasswordResetTokenGenerator):
    def _make_hash_value(self, user, timestamp):
        profile = getattr(user, 'userprofile', None)
        verified = getattr(profile, 'email_verified', False)
        return f'{user.pk}{timestamp}{user.email}{verified}'


email_verification_token = EmailVerificationTokenGenerator()


def can_send_email():
    return bool(
        getattr(settings, 'EMAIL_HOST', '')
        or getattr(settings, 'BREVO_API_KEY', '')
        or getattr(settings, 'RESEND_API_KEY', '')
        or getattr(settings, 'DEBUG', False)
    )


def _send_via_brevo(api_key, from_email, recipient_list, subject, plain_body, html_body=''):
    clean_key = (api_key or '').strip().strip('"').strip("'")
    clean_from = (from_email or '').strip().strip('"').strip("'")
    sender_name, sender_addr = parseaddr(clean_from)
    payload = {
        'sender': {
            'email': sender_addr or clean_from,
            **({'name': sender_name} if sender_name else {}),
        },
        'to': [{'email': addr} for addr in recipient_list],
        'subject': subject,
        'textContent': plain_body,
        **({'htmlContent': html_body} if html_body else {}),
    }
    req = Request(
        'https://api.brevo.com/v3/smtp/email',
        data=json.dumps(payload).encode('utf-8'),
        headers={
            'accept': 'application/json',
            'api-key': clean_key,
            'content-type': 'application/json',
            'User-Agent': 'LoyalKart/1.0',
        },
        method='POST',
    )
    timeout = int(getattr(settings, 'EMAIL_TIMEOUT', 10))
    with urlopen(req, timeout=timeout) as resp:
        return 200 <= resp.status < 300


def _send_via_resend(api_key, from_email, recipient_list, subject, plain_body, html_body=''):
    clean_key = (api_key or '').strip().strip('"').strip("'")
    clean_from = (from_email or '').strip().strip('"').strip("'")
    payload = {
        'from': clean_from,
        'to': list(recipient_list),
        'subject': subject,
        'text': plain_body,
        **({'html': html_body} if html_body else {}),
    }
    req = Request(
        'https://api.resend.com/emails',
        data=json.dumps(payload).encode('utf-8'),
        headers={
            'Authorization': f'Bearer {clean_key}',
            'Content-Type': 'application/json',
            'User-Agent': 'LoyalKart/1.0',
        },
        method='POST',
    )
    timeout = int(getattr(settings, 'EMAIL_TIMEOUT', 10))
    with urlopen(req, timeout=timeout) as resp:
        return 200 <= resp.status < 300


def dispatch_email(subject, plain_body, recipient_list, html_body=''):
    """Send transactional email via SMTP, Brevo/Resend HTTPS API, or DEBUG console fallback."""
    _set_last_email_error('')
    if not recipient_list or not can_send_email():
        _set_last_email_error('Email service not configured')
        return False

    from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'LoyalKart <noreply@loyalkart.com>')
    email_host = getattr(settings, 'EMAIL_HOST', '')
    brevo_key = getattr(settings, 'BREVO_API_KEY', '')
    resend_key = getattr(settings, 'RESEND_API_KEY', '')

    if email_host:
        try:
            send_mail(
                subject=subject,
                message=plain_body,
                from_email=from_email,
                recipient_list=recipient_list,
                html_message=html_body or None,
                fail_silently=False,
            )
            return True
        except Exception as exc:
            logger.exception('SMTP dispatch failed for %s', recipient_list)
            _set_last_email_error(f'SMTP error: {type(exc).__name__}')
            if not brevo_key and not resend_key:
                return False

    try:
        if brevo_key:
            return _send_via_brevo(brevo_key, from_email, recipient_list, subject, plain_body, html_body)
        if resend_key:
            return _send_via_resend(resend_key, from_email, recipient_list, subject, plain_body, html_body)
    except HTTPError as err:
        err_body = err.read().decode('utf-8', errors='replace')
        logger.error('Email API HTTP %s for %s: %s', err.code, recipient_list, err_body)
        detail = ''
        try:
            parsed = json.loads(err_body)
            detail = parsed.get('message') or parsed.get('code') or ''
        except ValueError:
            detail = err.reason or ''
        _set_last_email_error(f'Provider HTTP {err.code}: {detail}'.strip(': '))
        return False
    except (URLError, OSError, ValueError) as exc:
        logger.exception('HTTP email API dispatch failed for %s', recipient_list)
        _set_last_email_error(f'Network error: {getattr(exc, "reason", exc)}')
        return False

    if getattr(settings, 'DEBUG', False):
        try:
            send_mail(
                subject=subject,
                message=plain_body,
                from_email=from_email,
                recipient_list=recipient_list,
                html_message=html_body or None,
                fail_silently=False,
            )
            return True
        except Exception:
            logger.exception('Console email fallback failed for %s', recipient_list)
    return False


def resolve_frontend_origin(request):
    fallback = getattr(settings, 'FRONTEND_URL', 'https://loyalkart.vercel.app').rstrip('/')
    if request is None:
        return fallback

    origin = request.headers.get('Origin', '').strip().rstrip('/')
    allowed = set(getattr(settings, 'CORS_ALLOWED_ORIGINS', []))
    if fallback:
        allowed.add(fallback)
    if origin and origin in allowed:
        return origin
    return fallback


def decode_uid_to_user(uidb64):
    if not uidb64:
        return None
    try:
        uid = force_str(urlsafe_base64_decode(uidb64))
        return User.objects.select_related('userprofile').get(pk=uid)
    except (TypeError, ValueError, OverflowError, User.DoesNotExist):
        return None


OTP_EXPIRY_MINUTES = 10
OTP_MAX_ATTEMPTS = 5
OTP_RESEND_COOLDOWN_SECONDS = 25


def issue_email_verification_otp(user):
    """Generate, hash, and persist a 6-digit email verification OTP for user."""
    otp = f'{secrets.randbelow(1000000):06d}'
    profile, _ = UserProfile.objects.get_or_create(user=user)
    profile.email_otp_hash = make_password(otp)
    profile.email_otp_expires_at = timezone.now() + timedelta(minutes=OTP_EXPIRY_MINUTES)
    profile.email_otp_attempts = 0
    profile.save(update_fields=['email_otp_hash', 'email_otp_expires_at', 'email_otp_attempts'])
    return otp


def clear_email_verification_otp(profile):
    """Clear stored OTP credentials once consumed, expired, or verified via link."""
    if not profile:
        return
    if profile.email_otp_hash or profile.email_otp_expires_at is not None or profile.email_otp_attempts:
        profile.email_otp_hash = ''
        profile.email_otp_expires_at = None
        profile.email_otp_attempts = 0
        profile.save(update_fields=['email_otp_hash', 'email_otp_expires_at', 'email_otp_attempts'])


def get_otp_resend_wait_seconds(user):
    profile = getattr(user, 'userprofile', None)
    if not profile or not profile.email_otp_expires_at:
        return 0
    issued_at = profile.email_otp_expires_at - timedelta(minutes=OTP_EXPIRY_MINUTES)
    elapsed = (timezone.now() - issued_at).total_seconds()
    remaining = int(OTP_RESEND_COOLDOWN_SECONDS - elapsed)
    return max(0, remaining)


def verify_email_otp_code(user, code):
    """Validate 6-digit OTP and mark email verified inside an atomic transaction."""
    profile, _ = UserProfile.objects.get_or_create(user=user)
    if profile.email_verified:
        return False, 'Your email address is already verified. Please sign in.'

    if not profile.email_otp_hash or not profile.email_otp_expires_at:
        return False, 'No active verification OTP found. Please click Resend OTP.'

    if timezone.now() > profile.email_otp_expires_at:
        clear_email_verification_otp(profile)
        return False, 'Verification OTP has expired. Please request a new OTP.'

    if profile.email_otp_attempts >= OTP_MAX_ATTEMPTS:
        clear_email_verification_otp(profile)
        return False, 'Too many failed OTP attempts. Please request a new OTP.'

    if not check_password((code or '').strip(), profile.email_otp_hash):
        attempts = profile.email_otp_attempts + 1
        if attempts >= OTP_MAX_ATTEMPTS:
            clear_email_verification_otp(profile)
            return False, 'Too many failed OTP attempts. Please request a new OTP.'
        profile.email_otp_attempts = attempts
        profile.save(update_fields=['email_otp_attempts'])
        remaining = OTP_MAX_ATTEMPTS - attempts
        return False, f'Invalid OTP code. {remaining} attempt{"s" if remaining != 1 else ""} remaining.'

    with transaction.atomic():
        if not user.is_active:
            user.is_active = True
            user.save(update_fields=['is_active'])
        profile.email_verified = True
        profile.email_otp_hash = ''
        profile.email_otp_expires_at = None
        profile.email_otp_attempts = 0
        profile.save(update_fields=['email_verified', 'email_otp_hash', 'email_otp_expires_at', 'email_otp_attempts'])

    return True, ''


def send_verification_email(user, request=None):
    if not user.email or not can_send_email():
        return False

    otp = issue_email_verification_otp(user)
    origin = resolve_frontend_origin(request)
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = email_verification_token.make_token(user)
    verify_url = f'{origin}/#/verify-email/{uid}/{token}'

    safe_user = escape(user.username)
    safe_url = escape(verify_url)
    subject = f'Your LoyalKart Verification OTP: {otp}'
    plain_body = (
        f'Hi {user.username},\n\n'
        f'Your LoyalKart email verification OTP is: {otp}\n'
        f'This code expires in {OTP_EXPIRY_MINUTES} minutes. Enter it on the signup page to verify your email.\n\n'
        f'Alternatively, you can confirm via this link:\n'
        f'{verify_url}\n\n'
        f'If you did not create this account, you can safely ignore this message.\n'
    )
    html_body = (
        f'<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#191b1a;">'
        f'<h2 style="margin:0 0 12px;color:#191b1a;">Verify your LoyalKart email</h2>'
        f'<p style="margin:0 0 16px;color:#555954;line-height:1.5;">Hi {safe_user}, enter this 6-digit verification code on the signup page to activate your account:</p>'
        f'<div style="margin:20px 0;padding:16px;background:#edf3ef;border:1px solid #c5d6cc;border-radius:10px;text-align:center;">'
        f'<span style="font-family:monospace;font-size:30px;font-weight:700;letter-spacing:8px;color:#1f3d30;">{otp}</span>'
        f'</div>'
        f'<p style="margin:0 0 18px;font-size:13px;color:#555954;">This code expires in {OTP_EXPIRY_MINUTES} minutes.</p>'
        f'<p style="margin:0 0 16px;"><a href="{safe_url}" style="display:inline-block;padding:11px 20px;background:#1f3d30;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Or Verify via Link</a></p>'
        f'<p style="margin:0;font-size:12px;color:#767972;word-break:break-all;">Verification link: {safe_url}</p>'
        f'</div>'
    )

    return dispatch_email(subject, plain_body, [user.email], html_body=html_body)


def send_password_reset_email(user, request=None):
    if not user.email or not can_send_email():
        return False

    origin = resolve_frontend_origin(request)
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    reset_url = f'{origin}/#/reset-password/{uid}/{token}'

    safe_user = escape(user.username)
    safe_url = escape(reset_url)
    subject = 'Reset your LoyalKart password'
    plain_body = (
        f'Hi {user.username},\n\n'
        f'We received a request to reset your LoyalKart password. Use the secure link below to set a new password:\n\n'
        f'{reset_url}\n\n'
        f'This link expires automatically for your security. If you did not request a password reset, ignore this email.\n'
    )
    html_body = (
        f'<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a;">'
        f'<h2 style="margin:0 0 12px;color:#0f172a;">Reset your password</h2>'
        f'<p style="margin:0 0 16px;color:#475569;line-height:1.5;">Hi {safe_user}, click the button below to choose a new password for your LoyalKart account.</p>'
        f'<p style="margin:24px 0;"><a href="{safe_url}" style="display:inline-block;padding:12px 22px;background:#1d4ed8;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Reset Password</a></p>'
        f'<p style="margin:0;font-size:12px;color:#64748b;word-break:break-all;">Or copy and paste this link: {safe_url}</p>'
        f'</div>'
    )

    return dispatch_email(subject, plain_body, [user.email], html_body=html_body)


def notify_seller_product_deleted(seller, product_name, reason, admin_user=None):
    """Record an in-app SellerNotification and email the seller when an admin deletes their product."""
    clean_reason = (reason or '').strip() or 'Removed by store administrator.'
    deleted_by = admin_user.username if admin_user is not None else 'Store Admin'

    notice = SellerNotification.objects.create(
        seller=seller,
        product_name=product_name,
        reason=clean_reason,
        deleted_by=deleted_by,
    )

    email_sent = False
    if seller.email and can_send_email():
        safe_seller = escape(seller.username)
        safe_product = escape(product_name)
        safe_reason = escape(clean_reason)
        subject = f'Product Removed: {product_name}'
        plain_body = (
            f'Hi {seller.username},\n\n'
            f'Your product "{product_name}" has been removed from LoyalKart by {deleted_by}.\n\n'
            f'Reason: {clean_reason}\n\n'
            f'If you have questions, please contact LoyalKart store support.\n'
        )
        html_body = (
            f'<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#191b1a;">'
            f'<h2 style="margin:0 0 12px;color:#191b1a;">Product Listing Removed</h2>'
            f'<p style="margin:0 0 12px;color:#555954;line-height:1.5;">Hi {safe_seller}, your listing <strong>{safe_product}</strong> was removed by {escape(deleted_by)}.</p>'
            f'<div style="padding:14px;background:#fef3f2;border:1px solid #fecdca;border-radius:8px;color:#b42318;margin:16px 0;">'
            f'<strong>Reason:</strong> {safe_reason}'
            f'</div>'
            f'<p style="margin:0;font-size:13px;color:#767972;">You can also review this notice inside your Seller Hub.</p>'
            f'</div>'
        )
        email_sent = dispatch_email(subject, plain_body, [seller.email], html_body=html_body)

    return notice, email_sent
