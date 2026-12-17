import logging
from datetime import timedelta
from decimal import Decimal

from cloudinary.exceptions import Error as CloudinaryError
from django.db import DatabaseError, transaction
from django.conf import settings
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated, AllowAny, IsAdminUser
from django.contrib.auth.models import User
from django.db.models import F, ProtectedError, Q
from rest_framework import status
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.pagination import PageNumberPagination
from rest_framework_simplejwt.views import TokenObtainPairView
from requests.exceptions import RequestException

from .models import (
    Cart,
    CartItem,
    Category,
    Coupon,
    DeliveryAddress,
    Order,
    OrderItem,
    OrderNotification,
    Product,
    SellerNotification,
    StoreSettings,
    UserProfile,
)
from .serializers import (
    CartAddSerializer,
    CartRemoveSerializer,
    CartSerializer,
    CartUpdateSerializer,
    CategorySerializer,
    CheckoutSerializer,
    DeliveryAddressSerializer,
    EmailOTPConfirmSerializer,
    EmailOTPResendSerializer,
    EmailVerificationConfirmSerializer,
    MyTokenObtainPairSerializer,
    OrderNotificationSerializer,
    OrderSerializer,
    OrderStatusUpdateSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    ProductCreateSerializer,
    ProductSerializer,
    ProductUpdateSerializer,
    SellerNotificationSerializer,
    SellerOrderSerializer,
    SellerOrderStatusUpdateSerializer,
    UserProfileSerializer,
    UserRegistrationSerializer,
    UserSerializer,
    build_auth_response_for_user,
)
from .admin_views import require_admin_perm
from .services import (
    can_send_email,
    clear_email_verification_otp,
    ensure_order_tracking,
    get_last_email_error,
    get_otp_resend_wait_seconds,
    send_password_reset_email,
    send_verification_email,
    update_order_status,
)
from django.views.decorators.cache import cache_page

logger = logging.getLogger(__name__)


class ProductPagination(PageNumberPagination):
    page_size = 12
    page_size_query_param = 'page_size'
    max_page_size = 50


@api_view(['GET'])
def get_products(req):
    query = req.GET.get('q', '')
    category_id = req.GET.get('category', 'All')
    tag_filter = req.GET.get('tag', '').strip()

    products = (
        Product.objects.select_related('category', 'seller', 'seller__userprofile')
        .prefetch_related('variations')
        .all()
    )
    store_cfg = StoreSettings.get_solo()
    if store_cfg.auto_hide_out_of_stock:
        products = products.filter(stock__gt=0)
    else:
        products = products.exclude(hide_when_out_of_stock=True, stock__lte=0)

    if query:
        products = products.filter(
            Q(name__icontains=query) | Q(description__icontains=query) | Q(tags__icontains=query)
        )

    if tag_filter:
        products = products.filter(tags__icontains=tag_filter)

    if category_id and category_id != 'All':
        if category_id.isdigit():
            products = products.filter(category__id=category_id)
        else:
            products = products.filter(category__name=category_id)

    products = products.order_by('-created_at')

    paginator = ProductPagination()
    paginated_products = paginator.paginate_queryset(products, req)
    serializer = ProductSerializer(paginated_products, many=True, context={'request': req})
    return paginator.get_paginated_response(serializer.data)


@api_view(['GET'])
def get_product(req, pk):
    try:
        Product.objects.filter(id=pk).update(views_count=F('views_count') + 1)
        product = (
            Product.objects.select_related('category', 'seller', 'seller__userprofile')
            .prefetch_related('variations')
            .get(id=pk)
        )
        serializer = ProductSerializer(product, context={'request': req})
        return Response(serializer.data)
    except Product.DoesNotExist:
        return Response({'error': 'Product not found'}, status=404)


@api_view(['GET'])
@cache_page(60 * 15)  # Cache for 15 minutes
def get_category(req):
    category = Category.objects.all()
    serializer = CategorySerializer(category, many=True)
    return Response(serializer.data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_cart(req):
    cart, created = Cart.objects.prefetch_related('item__product').get_or_create(user=req.user)
    serializer = CartSerializer(cart)
    return Response(serializer.data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def add_to_cart(req):
    input_serializer = CartAddSerializer(data=req.data)
    if not input_serializer.is_valid():
        return Response(input_serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    product_id = input_serializer.validated_data['product_id']
    quantity = input_serializer.validated_data['quantity']
    try:
        product = Product.objects.get(pk=product_id)
    except Product.DoesNotExist:
        return Response({'error': 'Product not found'}, status=404)

    with transaction.atomic():
        cart, _ = Cart.objects.get_or_create(user=req.user)
        Cart.objects.select_for_update().get(pk=cart.pk)
        locked_product = Product.objects.select_for_update().get(pk=product.pk)
        if locked_product.stock <= 0:
            return Response(
                {'error': f'"{locked_product.name}" is currently out of stock.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        item = CartItem.objects.select_for_update().filter(
            cart=cart,
            product=locked_product,
        ).first()
        target_qty = quantity if item is None else item.quantity + quantity
        if target_qty > locked_product.stock:
            return Response(
                {'error': f'Only {locked_product.stock} left in stock for "{locked_product.name}".'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if item is None:
            CartItem.objects.create(cart=cart, product=locked_product, quantity=quantity)
        else:
            item.quantity = target_qty
            item.save(update_fields=['quantity'])
        updated_cart = Cart.objects.prefetch_related('item__product').get(pk=cart.pk)

    return Response(CartSerializer(updated_cart).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def remove_from_cart(req):
    input_serializer = CartRemoveSerializer(data=req.data)
    if not input_serializer.is_valid():
        return Response(input_serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    with transaction.atomic():
        cart = Cart.objects.select_for_update().filter(user=req.user).first()
        if cart is None:
            return Response({'error': 'Cart item not found'}, status=status.HTTP_404_NOT_FOUND)

        item = CartItem.objects.select_for_update().filter(
            pk=input_serializer.validated_data['item_id'],
            cart=cart,
        ).first()
        if item is None:
            return Response({'error': 'Cart item not found'}, status=status.HTTP_404_NOT_FOUND)

        item.delete()
        updated_cart = Cart.objects.prefetch_related('item__product').get(pk=cart.pk)

    return Response(CartSerializer(updated_cart).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def update_cart_quantity(req):
    input_serializer = CartUpdateSerializer(data=req.data)
    if not input_serializer.is_valid():
        return Response(input_serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    with transaction.atomic():
        cart = Cart.objects.select_for_update().filter(user=req.user).first()
        if cart is None:
            return Response({'error': 'Cart item not found'}, status=status.HTTP_404_NOT_FOUND)

        item = CartItem.objects.select_for_update().filter(
            pk=input_serializer.validated_data['item_id'],
            cart=cart,
        ).first()
        if item is None:
            return Response({'error': 'Cart item not found'}, status=status.HTTP_404_NOT_FOUND)

        quantity = input_serializer.validated_data['quantity']
        if quantity == 0:
            item.delete()
        else:
            locked_product = Product.objects.select_for_update().get(pk=item.product_id)
            if quantity > locked_product.stock:
                return Response(
                    {'error': f'Only {locked_product.stock} left in stock for "{locked_product.name}".'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            item.quantity = quantity
            item.save(update_fields=['quantity'])

        updated_cart = Cart.objects.prefetch_related('item__product').get(pk=cart.pk)

    return Response(CartSerializer(updated_cart).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_order(req):
    input_serializer = CheckoutSerializer(data=req.data)
    if not input_serializer.is_valid():
        return Response(input_serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    checkout = input_serializer.validated_data
    try:
        with transaction.atomic():
            cart = Cart.objects.select_for_update().filter(user=req.user).first()
            if cart is None:
                return Response({'error': 'Cart is empty'}, status=status.HTTP_400_BAD_REQUEST)

            items = list(cart.item.select_for_update().select_related('product'))
            if not items:
                return Response({'error': 'Cart is empty'}, status=status.HTTP_400_BAD_REQUEST)

            product_ids = sorted({item.product_id for item in items})
            locked_products = {
                p.pk: p
                for p in Product.objects.select_for_update()
                .filter(pk__in=product_ids)
                .order_by('pk')
            }
            for item in items:
                prod = locked_products[item.product_id]
                if prod.stock < item.quantity:
                    if prod.stock == 0:
                        return Response(
                            {'error': f'"{prod.name}" is out of stock.'},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    return Response(
                        {'error': f'Only {prod.stock} units of "{prod.name}" are left in stock.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            subtotal = sum(
                (locked_products[item.product_id].price * item.quantity for item in items),
                Decimal('0.00'),
            )
            coupon_code = (req.data.get('coupon_code') or '').strip().upper()
            discount_amount = Decimal('0.00')
            if coupon_code:
                coupon = Coupon.objects.filter(code=coupon_code, is_active=True).first()
                if coupon and (not coupon.expires_at or coupon.expires_at >= timezone.now()) and subtotal >= coupon.min_order_amount:
                    if coupon.discount_type == Coupon.TYPE_PERCENT:
                        discount_amount = (subtotal * coupon.discount_value / Decimal('100')).quantize(Decimal('0.01'))
                    elif coupon.discount_type == Coupon.TYPE_FIXED:
                        discount_amount = min(subtotal, coupon.discount_value)
                    elif coupon.discount_type == Coupon.TYPE_BOGO:
                        discount_amount = (subtotal * Decimal('0.50')).quantize(Decimal('0.01'))
                else:
                    coupon_code = ''

            total = max(Decimal('0.00'), subtotal - discount_amount)
            order = Order.objects.create(
                user=req.user,
                total_amount=total,
                shipping_name=checkout['name'],
                shipping_address=checkout['address'],
                phone_number=checkout['phone'],
                payment_method=checkout['payment_method'],
                coupon_code=coupon_code,
                discount_amount=discount_amount,
                estimated_delivery=(timezone.now().date() + timedelta(days=5)),
            )
            OrderItem.objects.bulk_create([
                OrderItem(
                    order=order,
                    product=locked_products[item.product_id],
                    product_name=locked_products[item.product_id].name,
                    quantity=item.quantity,
                    price=locked_products[item.product_id].price,
                )
                for item in items
            ])
            for item in items:
                prod = locked_products[item.product_id]
                prod.stock -= item.quantity
            for prod in locked_products.values():
                prod.save(update_fields=['stock'])
            cart.item.all().delete()
    except DatabaseError:
        logger.exception('Database error while creating order for user_id=%s', req.user.pk)
        return Response(
            {'error': 'Unable to create order. Please try again.'},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    return Response(
        {
            'message': 'Order created successfully',
            'order_id': order.pk,
            'tracking_number': order.tracking_number,
            'status': order.status,
            'status_label': order.get_status_display(),
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_orders(req):
    orders = Order.objects.select_related('user').prefetch_related(
        'item__product',
        'status_history',
    )

    if req.user.is_staff and req.GET.get('scope') == 'all':
        denied = require_admin_perm(req, 'can_manage_orders')
        if denied:
            return denied
        status_filter = req.GET.get('status', '').strip()
        if status_filter and status_filter != 'all':
            orders = orders.filter(status=status_filter)

        search_query = req.GET.get('q', '').strip()
        if search_query:
            q_filter = (
                Q(tracking_number__icontains=search_query)
                | Q(shipping_name__icontains=search_query)
                | Q(user__username__icontains=search_query)
            )
            cleaned_id = search_query.lstrip('#')
            if cleaned_id.isdigit():
                q_filter |= Q(pk=int(cleaned_id))
            orders = orders.filter(q_filter)
    else:
        orders = orders.filter(user=req.user)

    orders = list(orders.order_by('-created_at', '-id'))
    repaired_ids = []
    for order in orders:
        if not order.tracking_number or not order.status_history.all():
            if ensure_order_tracking(order):
                repaired_ids.append(order.pk)

    if repaired_ids:
        refreshed = {
            o.pk: o
            for o in Order.objects.select_related('user')
            .prefetch_related('item__product', 'status_history')
            .filter(pk__in=repaired_ids)
        }
        orders = [refreshed.get(o.pk, o) for o in orders]

    return Response(OrderSerializer(orders, many=True).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_order_detail(req, pk):
    orders = Order.objects.select_related('user').prefetch_related(
        'item__product',
        'status_history',
    )
    if req.user.is_staff:
        order = orders.filter(pk=pk).first()
    else:
        order = orders.filter(pk=pk, user=req.user).first()

    if order is None:
        return Response({'error': 'Order not found'}, status=status.HTTP_404_NOT_FOUND)

    if ensure_order_tracking(order):
        order = orders.get(pk=order.pk)

    return Response(OrderSerializer(order).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def track_order(req):
    query = req.GET.get('q', '').strip()
    if not query:
        return Response(
            {'error': 'Provide an order ID or tracking number.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    orders = Order.objects.select_related('user').prefetch_related(
        'item__product',
        'status_history',
    )
    if not req.user.is_staff:
        orders = orders.filter(user=req.user)

    cleaned_id = query.lstrip('#')
    lookup = Q(tracking_number__iexact=query)
    if cleaned_id.isdigit():
        lookup |= Q(pk=int(cleaned_id))

    order = orders.filter(lookup).first()
    if order is None:
        return Response({'error': 'Order not found'}, status=status.HTTP_404_NOT_FOUND)

    if ensure_order_tracking(order):
        order = orders.get(pk=order.pk)

    return Response(OrderSerializer(order).data)


@api_view(['POST', 'PATCH'])
@permission_classes([IsAuthenticated, IsAdminUser])
def update_order_status_view(req, pk):
    denied = require_admin_perm(req, 'can_manage_orders')
    if denied:
        return denied

    order = Order.objects.filter(pk=pk).first()
    if order is None:
        return Response({'error': 'Order not found'}, status=status.HTTP_404_NOT_FOUND)

    serializer = OrderStatusUpdateSerializer(data=req.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    data = serializer.validated_data
    with transaction.atomic():
        update_order_status(
            order,
            new_status=data['status'],
            note=data.get('note', ''),
            location=data.get('location', ''),
            carrier=data.get('carrier'),
            estimated_delivery=data.get('estimated_delivery'),
        )
        updated_order = Order.objects.select_related('user').prefetch_related(
            'item__product',
            'status_history',
        ).get(pk=order.pk)

    return Response(OrderSerializer(updated_order).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_notifications(req):
    notifications = OrderNotification.objects.select_related('order').filter(user=req.user)[:30]
    unread_count = OrderNotification.objects.filter(user=req.user, is_read=False).count()
    return Response({
        'unread_count': unread_count,
        'notifications': OrderNotificationSerializer(notifications, many=True).data,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def mark_notifications_read(req):
    notification_id = req.data.get('notification_id')
    order_id = req.data.get('order_id')

    qs = OrderNotification.objects.filter(user=req.user, is_read=False)
    if notification_id:
        qs = qs.filter(pk=notification_id)
    elif order_id:
        qs = qs.filter(order_id=order_id)

    qs.update(is_read=True)
    unread_count = OrderNotification.objects.filter(user=req.user, is_read=False).count()
    return Response({'unread_count': unread_count})


@api_view(['POST'])
@permission_classes([AllowAny])
def register_view(req):
    serializer = UserRegistrationSerializer(data=req.data)
    if serializer.is_valid():
        user = serializer.save()
        sent = send_verification_email(user, req)
        requires_verification = bool(
            getattr(settings, 'REQUIRE_EMAIL_VERIFICATION', False)
            and getattr(settings, 'EMAIL_HOST', '')
        )
        return Response(
            {
                'message': (
                    f'Account created! Enter the 6-digit verification OTP sent to {user.email}.'
                    if sent
                    else 'Account created! Verify your email address to activate full security.'
                ),
                'user': UserSerializer(user).data,
                'email': user.email,
                'email_verification_sent': sent,
                'otp_sent': sent,
                'otp_expires_minutes': 10,
                'email_error': '' if sent else get_last_email_error(),
                'requires_email_verification': requires_verification,
            },
            status=status.HTTP_201_CREATED,
        )
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['POST'])
@permission_classes([AllowAny])
def verify_email_confirm(req):
    serializer = EmailVerificationConfirmSerializer(data=req.data)
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err), **serializer.errors}, status=status.HTTP_400_BAD_REQUEST)

    user = serializer.validated_data['user']
    with transaction.atomic():
        if not user.is_active:
            user.is_active = True
            user.save(update_fields=['is_active'])
        profile, _ = UserProfile.objects.get_or_create(user=user)
        if not profile.email_verified:
            profile.email_verified = True
            profile.save(update_fields=['email_verified'])
        clear_email_verification_otp(profile)

    try:
        auth_payload = build_auth_response_for_user(user)
    except AuthenticationFailed as err:
        return Response({'error': str(err)}, status=status.HTTP_403_FORBIDDEN)

    return Response({
        'message': 'Email verified successfully. You are now signed in.',
        **auth_payload,
    })


@api_view(['POST'])
@permission_classes([AllowAny])
def verify_email_otp_confirm(req):
    serializer = EmailOTPConfirmSerializer(data=req.data)
    if not serializer.is_valid():
        return _serializer_error_response(serializer)

    user = serializer.validated_data['user']
    try:
        auth_payload = build_auth_response_for_user(user)
    except AuthenticationFailed as err:
        return Response({'error': str(err)}, status=status.HTTP_403_FORBIDDEN)

    return Response({
        'message': 'Email verified via OTP. You are now signed in.',
        **auth_payload,
    })


@api_view(['POST'])
@permission_classes([AllowAny])
def verify_email_otp_resend(req):
    serializer = EmailOTPResendSerializer(data=req.data)
    if not serializer.is_valid():
        return _serializer_error_response(serializer)

    email = serializer.validated_data['email']
    user = User.objects.select_related('userprofile').filter(email__iexact=email).first()
    if user is None:
        return Response(
            {'error': 'No account found with this email address.'},
            status=status.HTTP_404_NOT_FOUND,
        )

    profile, _ = UserProfile.objects.get_or_create(user=user)
    if profile.email_verified:
        return Response(
            {'error': 'Your email address is already verified. Please sign in.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    wait_seconds = get_otp_resend_wait_seconds(user)
    if wait_seconds > 0:
        return Response(
            {
                'error': f'Please wait {wait_seconds}s before requesting a new OTP.',
                'retry_after': wait_seconds,
            },
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    if not can_send_email():
        return Response(
            {'error': 'Email delivery is not configured on the server yet.'},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    sent = send_verification_email(user, req)
    if not sent:
        err_hint = get_last_email_error()
        return Response(
            {
                'error': (
                    f'Could not send OTP right now ({err_hint}).'
                    if err_hint
                    else 'Could not send OTP right now. Please try again later.'
                )
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return Response({
        'message': f'A new 6-digit verification OTP has been sent to {user.email}.',
        'otp_expires_minutes': 10,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def resend_verification_email(req):
    profile, _ = UserProfile.objects.get_or_create(user=req.user)
    if profile.email_verified:
        return Response({'message': 'Your email address is already verified.'})
    if not req.user.email:
        return Response(
            {'error': 'Add an email address in your profile first.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not can_send_email():
        return Response(
            {'error': 'Email delivery is not configured on the server yet.'},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    sent = send_verification_email(req.user, req)
    if not sent:
        err_hint = get_last_email_error()
        return Response(
            {
                'error': (
                    f'Could not send verification email right now ({err_hint}).'
                    if err_hint
                    else 'Could not send verification email right now. Please try again later.'
                )
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return Response({'message': f'Verification link sent to {req.user.email}.'})


@api_view(['POST'])
@permission_classes([AllowAny])
def password_reset_request(req):
    serializer = PasswordResetRequestSerializer(data=req.data)
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err), **serializer.errors}, status=status.HTTP_400_BAD_REQUEST)

    email = serializer.validated_data['email']
    user = User.objects.select_related('userprofile').filter(email__iexact=email).first()
    profile = getattr(user, 'userprofile', None) if user is not None else None
    if user is None or not user.is_active or (profile and profile.is_blocked):
        return Response(
            {'error': 'No active account found with that email address.'},
            status=status.HTTP_404_NOT_FOUND,
        )

    if not can_send_email():
        return Response(
            {
                'error': (
                    'Password reset email service is not configured yet. Set BREVO_API_KEY '
                    '(or EMAIL_HOST, EMAIL_HOST_USER, and EMAIL_HOST_PASSWORD) on the backend environment.'
                )
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    sent = send_password_reset_email(user, req)
    if not sent:
        err_hint = get_last_email_error()
        return Response(
            {
                'error': (
                    f'Unable to send password reset email right now ({err_hint}).'
                    if err_hint
                    else 'Unable to send password reset email right now. Please try again.'
                )
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    return Response({
        'message': f'A password reset link has been sent to {user.email}.',
    })


@api_view(['POST'])
@permission_classes([AllowAny])
def password_reset_confirm(req):
    serializer = PasswordResetConfirmSerializer(data=req.data)
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err), **serializer.errors}, status=status.HTTP_400_BAD_REQUEST)

    user = serializer.validated_data['user']
    new_password = serializer.validated_data['new_password']
    user.set_password(new_password)
    user.save(update_fields=['password'])

    try:
        auth_payload = build_auth_response_for_user(user)
    except AuthenticationFailed as err:
        return Response({'error': str(err)}, status=status.HTTP_403_FORBIDDEN)

    return Response({
        'message': 'Password reset successful. You are now signed in.',
        **auth_payload,
    })


@api_view(['GET', 'PUT'])
@permission_classes([IsAuthenticated])
def get_profile(req):
    UserProfile.objects.get_or_create(user=req.user)
    user = User.objects.select_related('userprofile').get(pk=req.user.pk)

    if req.method == 'PUT':
        serializer = UserProfileSerializer(user, data=req.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        serializer.save()
        user = User.objects.select_related('userprofile').get(pk=user.pk)
        return Response(UserProfileSerializer(user).data)

    return Response(UserProfileSerializer(user).data)


def _save_product_from_request(req, serializer_cls, instance=None, partial=False, save_kwargs=None):
    input_serializer = serializer_cls(instance=instance, data=req.data, partial=partial)
    if not input_serializer.is_valid():
        first_error = next(iter(input_serializer.errors.values()))[0]
        return None, Response({'error': str(first_error)}, status=status.HTTP_400_BAD_REQUEST)

    if req.FILES.get('image') and not settings.CLOUDINARY_URL:
        return None, Response(
            {
                'error': (
                    'Image uploads require persistent storage. Configure '
                    'CLOUDINARY_URL on the backend Vercel project and redeploy.'
                )
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    action_verb = 'update' if instance is not None else 'create'
    try:
        product = input_serializer.save(**(save_kwargs or {}))
    except DatabaseError:
        logger.exception('Database error while attempting to %s product for user_id=%s', action_verb, req.user.pk)
        return None, Response(
            {'error': f'Unable to {action_verb} product. Please try again.'},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
    except (CloudinaryError, OSError, RequestException):
        logger.exception('Image storage error while attempting to %s product for user_id=%s', action_verb, req.user.pk)
        return None, Response(
            {'error': 'Unable to store the product image. Please try again.'},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    return product, None


@api_view(['POST'])
@permission_classes([IsAuthenticated, IsAdminUser])
def create_product(req):
    product, error_response = _save_product_from_request(req, ProductCreateSerializer)
    if error_response is not None:
        return error_response

    return Response(
        ProductSerializer(product, context={'request': req}).data,
        status=status.HTTP_201_CREATED,
    )


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def seller_products(req):
    profile, _ = UserProfile.objects.get_or_create(user=req.user)

    if req.method == 'POST':
        product, error_response = _save_product_from_request(
            req,
            ProductCreateSerializer,
            save_kwargs={'seller': req.user},
        )
        if error_response is not None:
            return error_response

        if not profile.is_seller:
            profile.is_seller = True
            profile.save(update_fields=['is_seller'])

        return Response(
            ProductSerializer(product, context={'request': req}).data,
            status=status.HTTP_201_CREATED,
        )

    products = (
        Product.objects.select_related('category', 'seller', 'seller__userprofile')
        .filter(seller=req.user)
        .order_by('-created_at', '-id')
    )
    seller_order_qs = (
        Order.objects.filter(item__product__seller=req.user)
        .prefetch_related('item__product')
        .distinct()
    )
    total_revenue = Decimal('0.00')
    pending_orders = 0
    for order in seller_order_qs:
        if order.status not in (Order.STATUS_DELIVERED, Order.STATUS_CANCELLED):
            pending_orders += 1
        if order.status != Order.STATUS_CANCELLED:
            for item in order.item.all():
                if item.product_id and item.product.seller_id == req.user.pk:
                    total_revenue += item.price * item.quantity

    admin_notices = SellerNotification.objects.filter(seller=req.user, is_read=False)

    return Response({
        'store_name': profile.store_name or req.user.username,
        'is_seller': profile.is_seller,
        'stats': {
            'total_products': products.count(),
            'total_orders': seller_order_qs.count(),
            'active_orders': pending_orders,
            'total_revenue': f'{total_revenue:.2f}',
        },
        'products': ProductSerializer(products, many=True, context={'request': req}).data,
        'admin_notices': SellerNotificationSerializer(admin_notices, many=True).data,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def seller_mark_notifications_read(req):
    notice_id = req.data.get('notice_id')
    qs = SellerNotification.objects.filter(seller=req.user, is_read=False)
    if notice_id:
        qs = qs.filter(pk=notice_id)
    updated = qs.update(is_read=True)
    return Response({'marked_read': updated})


@api_view(['GET', 'PATCH', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def seller_product_detail(req, pk):
    product = (
        Product.objects.select_related('category', 'seller', 'seller__userprofile')
        .filter(pk=pk, seller=req.user)
        .first()
    )
    if product is None:
        return Response({'error': 'Product not found'}, status=status.HTTP_404_NOT_FOUND)

    if req.method == 'GET':
        return Response(ProductSerializer(product, context={'request': req}).data)

    if req.method == 'DELETE':
        try:
            product.delete()
        except ProtectedError:
            return Response(
                {'error': 'Cannot delete a product with existing customer orders. Edit its details instead.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)

    updated_product, error_response = _save_product_from_request(
        req,
        ProductUpdateSerializer,
        instance=product,
        partial=(req.method == 'PATCH'),
    )
    if error_response is not None:
        return error_response

    return Response(ProductSerializer(updated_product, context={'request': req}).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def seller_orders(req):
    orders_qs = (
        Order.objects.select_related('user')
        .prefetch_related('item__product', 'status_history')
        .filter(item__product__seller=req.user)
        .distinct()
    )

    status_filter = req.GET.get('status', '').strip()
    if status_filter and status_filter != 'all':
        orders_qs = orders_qs.filter(status=status_filter)

    search_query = req.GET.get('q', '').strip()
    if search_query:
        q_filter = (
            Q(tracking_number__icontains=search_query)
            | Q(shipping_name__icontains=search_query)
            | Q(user__username__icontains=search_query)
            | Q(item__product__name__icontains=search_query)
        )
        cleaned_id = search_query.lstrip('#')
        if cleaned_id.isdigit():
            q_filter |= Q(pk=int(cleaned_id))
        orders_qs = orders_qs.filter(q_filter).distinct()

    orders_list = list(orders_qs.order_by('-created_at', '-id'))
    repaired_ids = [
        o.pk
        for o in orders_list
        if (not o.tracking_number or not o.status_history.all()) and ensure_order_tracking(o)
    ]
    if repaired_ids:
        refreshed = {
            o.pk: o
            for o in Order.objects.select_related('user')
            .prefetch_related('item__product', 'status_history')
            .filter(pk__in=repaired_ids)
        }
        orders_list = [refreshed.get(o.pk, o) for o in orders_list]

    serializer = SellerOrderSerializer(
        orders_list,
        many=True,
        context={'seller': req.user, 'request': req},
    )
    return Response(serializer.data)


@api_view(['POST', 'PATCH'])
@permission_classes([IsAuthenticated])
def seller_update_order_status(req, pk):
    order = (
        Order.objects.filter(pk=pk, item__product__seller=req.user)
        .distinct()
        .first()
    )
    if order is None:
        return Response(
            {'error': 'Order not found for your seller products.'},
            status=status.HTTP_404_NOT_FOUND,
        )

    if order.status in (
        Order.STATUS_SHIPPED,
        Order.STATUS_OUT_FOR_DELIVERY,
        Order.STATUS_DELIVERED,
        Order.STATUS_CANCELLED,
    ):
        return Response(
            {'error': 'Once shipped, order status can no longer be updated by the seller.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    serializer = SellerOrderStatusUpdateSerializer(data=req.data)
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err), **serializer.errors}, status=status.HTTP_400_BAD_REQUEST)

    data = serializer.validated_data
    with transaction.atomic():
        update_order_status(
            order,
            new_status=data['status'],
            note=data.get('note', ''),
            location=data.get('location', ''),
            carrier=data.get('carrier'),
            estimated_delivery=data.get('estimated_delivery'),
        )
        updated_order = Order.objects.select_related('user').prefetch_related(
            'item__product',
            'status_history',
        ).get(pk=order.pk)

    return Response(
        SellerOrderSerializer(
            updated_order,
            context={'seller': req.user, 'request': req},
        ).data
    )


class MyTokenObtainPairView(TokenObtainPairView):
    serializer_class = MyTokenObtainPairSerializer


def _serializer_error_response(serializer):
    first_err = next(iter(serializer.errors.values()))
    msg = first_err[0] if isinstance(first_err, list) and first_err else str(first_err)
    return Response({'error': str(msg), **serializer.errors}, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def addresses_list_create(req):
    if req.method == 'GET':
        addresses = DeliveryAddress.objects.filter(user=req.user)
        return Response(DeliveryAddressSerializer(addresses, many=True).data)

    serializer = DeliveryAddressSerializer(data=req.data)
    if not serializer.is_valid():
        return _serializer_error_response(serializer)

    with transaction.atomic():
        has_existing = DeliveryAddress.objects.filter(user=req.user).exists()
        make_default = bool(serializer.validated_data.get('is_default', False)) or not has_existing
        if make_default:
            DeliveryAddress.objects.filter(user=req.user, is_default=True).update(is_default=False)
        address = serializer.save(user=req.user, is_default=make_default)

    return Response(DeliveryAddressSerializer(address).data, status=status.HTTP_201_CREATED)


@api_view(['GET', 'PUT', 'PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def address_detail(req, pk):
    address = DeliveryAddress.objects.filter(pk=pk, user=req.user).first()
    if address is None:
        return Response({'error': 'Delivery address not found.'}, status=status.HTTP_404_NOT_FOUND)

    if req.method == 'GET':
        return Response(DeliveryAddressSerializer(address).data)

    if req.method == 'DELETE':
        was_default = address.is_default
        with transaction.atomic():
            address.delete()
            if was_default:
                replacement = DeliveryAddress.objects.filter(user=req.user).first()
                if replacement and not replacement.is_default:
                    replacement.is_default = True
                    replacement.save(update_fields=['is_default', 'updated_at'])
        remaining = DeliveryAddress.objects.filter(user=req.user)
        return Response({
            'message': 'Delivery address removed.',
            'addresses': DeliveryAddressSerializer(remaining, many=True).data,
        })

    partial = req.method == 'PATCH'
    serializer = DeliveryAddressSerializer(address, data=req.data, partial=partial)
    if not serializer.is_valid():
        return _serializer_error_response(serializer)

    with transaction.atomic():
        make_default = serializer.validated_data.get('is_default', address.is_default)
        if make_default:
            DeliveryAddress.objects.filter(user=req.user, is_default=True).exclude(pk=address.pk).update(is_default=False)
        updated = serializer.save(is_default=bool(make_default))

    return Response(DeliveryAddressSerializer(updated).data)


@api_view(['POST', 'PATCH'])
@permission_classes([IsAuthenticated])
def address_set_default(req, pk):
    address = DeliveryAddress.objects.filter(pk=pk, user=req.user).first()
    if address is None:
        return Response({'error': 'Delivery address not found.'}, status=status.HTTP_404_NOT_FOUND)

    with transaction.atomic():
        DeliveryAddress.objects.filter(user=req.user, is_default=True).exclude(pk=address.pk).update(is_default=False)
        if not address.is_default:
            address.is_default = True
            address.save(update_fields=['is_default', 'updated_at'])

    return Response(DeliveryAddressSerializer(address).data)
