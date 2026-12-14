from django.conf import settings
from django.core.mail import send_mail
from django.db.models import F

from .models import Order, OrderNotification, OrderStatusHistory, Product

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
