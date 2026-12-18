import csv
from datetime import datetime, timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.core.cache import cache
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import F, ProtectedError, Q, Sum
from django.http import HttpResponse
from django.utils import timezone
from django.utils.text import slugify
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from .models import (
    Cart,
    Category,
    Coupon,
    FlashSale,
    Order,
    OrderItem,
    Product,
    ProductReview,
    ProductVariation,
    ReturnRequest,
    StaffPermission,
    StoreSettings,
    SupportInquiry,
    UserProfile,
)
from .serializers import (
    AdminCategorySerializer,
    CouponSerializer,
    FlashSaleSerializer,
    OrderSerializer,
    ProductCreateSerializer,
    ProductReviewSerializer,
    ProductSerializer,
    ProductUpdateSerializer,
    ProductVariationSerializer,
    ReturnRequestSerializer,
    StaffPermissionSerializer,
    StoreSettingsSerializer,
    SupportInquirySerializer,
    get_staff_permissions_dict,
)
from .services import (
    can_send_email,
    create_status_event_and_notify,
    dispatch_email,
    notify_seller_product_deleted,
    send_password_reset_email,
)


def require_admin_perm(req, perm_field):
    if not req.user.is_authenticated or not req.user.is_staff:
        return Response({'error': 'Admin credentials required.'}, status=status.HTTP_403_FORBIDDEN)
    if req.user.is_superuser:
        return None
    perms = get_staff_permissions_dict(req.user)
    if not perms or not perms.get(perm_field, False):
        return Response(
            {'error': 'You do not have permission to access this admin section.'},
            status=status.HTTP_403_FORBIDDEN,
        )
    return None


def _unique_slug(name, exclude_pk=None):
    base = slugify(name) or 'category'
    candidate = base
    idx = 2
    while Category.objects.filter(slug=candidate).exclude(pk=exclude_pk).exists():
        candidate = f'{base}-{idx}'
        idx += 1
    return candidate


# ---------------------------------------------------------------------------
# SECTION 1: PRODUCT & INVENTORY MANAGEMENT
# ---------------------------------------------------------------------------

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_catalog_overview(req):
    denied = require_admin_perm(req, 'can_manage_products')
    if denied:
        return denied

    products = (
        Product.objects.select_related('category', 'seller', 'seller__userprofile')
        .prefetch_related('variations')
        .order_by('-created_at', '-id')
    )
    categories = Category.objects.select_related('parent').order_by('name')
    low_stock_items = [p for p in products if 0 < p.stock <= p.low_stock_threshold]
    out_of_stock_items = [p for p in products if p.stock == 0]
    store_cfg = StoreSettings.get_solo()

    return Response({
        'products': ProductSerializer(products, many=True, context={'request': req}).data,
        'categories': AdminCategorySerializer(categories, many=True).data,
        'inventory_summary': {
            'total_products': len(products),
            'low_stock_count': len(low_stock_items),
            'out_of_stock_count': len(out_of_stock_items),
            'auto_hide_out_of_stock': store_cfg.auto_hide_out_of_stock,
        },
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def admin_product_create(req):
    denied = require_admin_perm(req, 'can_manage_products')
    if denied:
        return denied

    serializer = ProductCreateSerializer(data=req.data)
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err)}, status=status.HTTP_400_BAD_REQUEST)

    if req.FILES.get('image') and not settings.CLOUDINARY_URL:
        return Response(
            {'error': 'Image uploads require CLOUDINARY_URL on the backend environment.'},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    product = serializer.save()
    return Response(ProductSerializer(product, context={'request': req}).data, status=status.HTTP_201_CREATED)


@api_view(['PATCH', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def admin_product_detail(req, pk):
    denied = require_admin_perm(req, 'can_manage_products')
    if denied:
        return denied

    product = (
        Product.objects.select_related('category', 'seller')
        .prefetch_related('variations')
        .filter(pk=pk)
        .first()
    )
    if product is None:
        return Response({'error': 'Product not found'}, status=status.HTTP_404_NOT_FOUND)

    if req.method == 'DELETE':
        reason = (req.data.get('reason') or req.GET.get('reason') or '').strip()
        if product.seller_id and not reason:
            return Response(
                {'error': 'Please provide a reason before deleting a seller product.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        seller = product.seller
        product_name = product.name
        with transaction.atomic():
            # Preserve customer order history snapshots while letting admin delete any product without restriction
            OrderItem.objects.filter(product=product).update(
                product=None,
                product_name=product_name,
            )
            product.delete()

        email_sent = False
        if seller is not None:
            _, email_sent = notify_seller_product_deleted(
                seller,
                product_name,
                reason,
                admin_user=req.user,
            )

        return Response(
            {
                'message': f'Product "{product_name}" deleted.',
                'seller_notified': seller is not None,
                'email_sent': email_sent,
                'reason': reason,
            },
            status=status.HTTP_200_OK,
        )

    serializer = ProductUpdateSerializer(product, data=req.data, partial=(req.method == 'PATCH'))
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err)}, status=status.HTTP_400_BAD_REQUEST)

    if req.FILES.get('image') and not settings.CLOUDINARY_URL:
        return Response(
            {'error': 'Image uploads require CLOUDINARY_URL on the backend environment.'},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    updated = serializer.save()
    return Response(ProductSerializer(updated, context={'request': req}).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def admin_product_variation_create(req, product_pk):
    denied = require_admin_perm(req, 'can_manage_products')
    if denied:
        return denied

    product = Product.objects.filter(pk=product_pk).first()
    if product is None:
        return Response({'error': 'Product not found'}, status=status.HTTP_404_NOT_FOUND)

    serializer = ProductVariationSerializer(data=req.data)
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err)}, status=status.HTTP_400_BAD_REQUEST)

    variation = serializer.save(product=product)
    return Response(ProductVariationSerializer(variation).data, status=status.HTTP_201_CREATED)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def admin_variation_detail(req, pk):
    denied = require_admin_perm(req, 'can_manage_products')
    if denied:
        return denied

    variation = ProductVariation.objects.filter(pk=pk).first()
    if variation is None:
        return Response({'error': 'Variation not found'}, status=status.HTTP_404_NOT_FOUND)

    if req.method == 'DELETE':
        variation.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    serializer = ProductVariationSerializer(variation, data=req.data, partial=True)
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err)}, status=status.HTTP_400_BAD_REQUEST)

    variation = serializer.save()
    return Response(ProductVariationSerializer(variation).data)


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def admin_categories(req):
    denied = require_admin_perm(req, 'can_manage_products')
    if denied:
        return denied

    if req.method == 'GET':
        categories = Category.objects.select_related('parent').order_by('name')
        return Response(AdminCategorySerializer(categories, many=True).data)

    name = (req.data.get('name') or '').strip()
    if not name:
        return Response({'error': 'Category name is required.'}, status=status.HTTP_400_BAD_REQUEST)
    if len(name) > 100:
        return Response({'error': 'Category name must be 100 characters or less.'}, status=status.HTTP_400_BAD_REQUEST)
    if Category.objects.filter(name__iexact=name).exists():
        return Response({'error': 'Category with this name already exists.'}, status=status.HTTP_400_BAD_REQUEST)

    parent_id = req.data.get('parent') or None
    parent = None
    if parent_id:
        parent = Category.objects.filter(pk=parent_id).first()
        if parent is None:
            return Response({'error': 'Selected parent category does not exist.'}, status=status.HTTP_400_BAD_REQUEST)
    collection_tag = (req.data.get('collection_tag') or '').strip()[:80]
    raw_slug = (req.data.get('slug') or '').strip()
    if raw_slug:
        if Category.objects.filter(slug__iexact=raw_slug).exists():
            return Response({'error': 'Category with this slug already exists.'}, status=status.HTTP_400_BAD_REQUEST)
        slug = raw_slug.lower()
    else:
        slug = _unique_slug(name)

    category = Category.objects.create(
        name=name,
        slug=slug,
        parent=parent,
        collection_tag=collection_tag,
    )
    cache.clear()
    return Response(AdminCategorySerializer(category).data, status=status.HTTP_201_CREATED)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def admin_category_detail(req, pk):
    denied = require_admin_perm(req, 'can_manage_products')
    if denied:
        return denied

    category = Category.objects.filter(pk=pk).first()
    if category is None:
        return Response({'error': 'Category not found'}, status=status.HTTP_404_NOT_FOUND)

    if req.method == 'DELETE':
        try:
            category.delete()
        except ProtectedError:
            return Response(
                {'error': 'Cannot delete category while products still belong to it.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        cache.clear()
        return Response(status=status.HTTP_204_NO_CONTENT)

    name = (req.data.get('name') or category.name).strip()
    if Category.objects.filter(name__iexact=name).exclude(pk=pk).exists():
        return Response({'error': 'Another category already has that name.'}, status=status.HTTP_400_BAD_REQUEST)

    category.name = name
    if 'collection_tag' in req.data:
        category.collection_tag = (req.data.get('collection_tag') or '').strip()
    if 'parent' in req.data:
        parent_id = req.data.get('parent')
        category.parent = (
            Category.objects.filter(pk=parent_id).exclude(pk=pk).first()
            if parent_id
            else None
        )
    category.save()
    cache.clear()
    return Response(AdminCategorySerializer(category).data)


# ---------------------------------------------------------------------------
# SECTION 2: ORDER & FULFILLMENT MANAGEMENT (LABELS + RETURNS/REFUNDS)
# ---------------------------------------------------------------------------

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_order_document(req, pk):
    denied = require_admin_perm(req, 'can_manage_orders')
    if denied:
        return denied

    order = Order.objects.select_related('user').prefetch_related('item__product', 'status_history').filter(pk=pk).first()
    if order is None:
        return Response({'error': 'Order not found'}, status=status.HTTP_404_NOT_FOUND)

    doc_type = (req.GET.get('type') or 'invoice').strip().lower()
    store_cfg = StoreSettings.get_solo()
    serialized = OrderSerializer(order).data

    return Response({
        'document_type': doc_type,
        'generated_at': timezone.now().isoformat(),
        'store_name': 'LoyalKart',
        'tax_rate_percent': str(store_cfg.tax_rate_percent),
        'order': serialized,
    })


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def admin_returns_list(req):
    denied = require_admin_perm(req, 'can_manage_orders')
    if denied:
        return denied

    if req.method == 'GET':
        returns = ReturnRequest.objects.select_related('order', 'order__user').order_by('-created_at', '-id')
        return Response(ReturnRequestSerializer(returns, many=True).data)

    order_id = req.data.get('order')
    reason = (req.data.get('reason') or '').strip()
    order = Order.objects.filter(pk=order_id).first()
    if order is None:
        return Response({'error': 'Order not found.'}, status=status.HTTP_404_NOT_FOUND)
    if not reason:
        return Response({'error': 'Return reason is required.'}, status=status.HTTP_400_BAD_REQUEST)

    refund_amount = req.data.get('refund_amount') or order.total_amount
    ret = ReturnRequest.objects.create(
        order=order,
        reason=reason,
        refund_amount=Decimal(str(refund_amount)),
        admin_note=(req.data.get('admin_note') or '').strip(),
    )
    return Response(ReturnRequestSerializer(ret).data, status=status.HTTP_201_CREATED)


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def admin_return_detail(req, pk):
    denied = require_admin_perm(req, 'can_manage_orders')
    if denied:
        return denied

    ret = ReturnRequest.objects.select_related('order').prefetch_related('order__item').filter(pk=pk).first()
    if ret is None:
        return Response({'error': 'Return request not found.'}, status=status.HTTP_404_NOT_FOUND)

    next_status = req.data.get('status', ret.status)
    if next_status not in dict(ReturnRequest.STATUS_CHOICES):
        return Response({'error': 'Invalid return status.'}, status=status.HTTP_400_BAD_REQUEST)

    with transaction.atomic():
        ret.status = next_status
        if 'refund_amount' in req.data and req.data['refund_amount'] is not None:
            ret.refund_amount = Decimal(str(req.data['refund_amount']))
        if 'admin_note' in req.data:
            ret.admin_note = (req.data.get('admin_note') or '').strip()

        restock = bool(req.data.get('restock', False))
        if restock and not ret.restocked:
            for item in ret.order.item.all():
                if item.product_id:
                    Product.objects.filter(pk=item.product_id).update(stock=F('stock') + item.quantity)
            ret.restocked = True

        ret.save()

        if next_status == ReturnRequest.STATUS_REFUNDED and ret.order.status != Order.STATUS_CANCELLED:
            ret.order.status = Order.STATUS_CANCELLED
            ret.order._skip_status_signal = True
            ret.order.save(update_fields=['status', 'updated_at'])
            create_status_event_and_notify(
                ret.order,
                Order.STATUS_CANCELLED,
                note=f'Refund of ${ret.refund_amount:.2f} processed.',
            )

    return Response(ReturnRequestSerializer(ret).data)


# ---------------------------------------------------------------------------
# SECTION 3: CUSTOMER MANAGEMENT (CRM)
# ---------------------------------------------------------------------------

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_customers_list(req):
    denied = require_admin_perm(req, 'can_manage_customers')
    if denied:
        return denied

    query = (req.GET.get('q') or '').strip()
    customers_qs = (
        User.objects.select_related('userprofile')
        .prefetch_related('order_set')
        .filter(is_staff=False)
        .order_by('-date_joined', '-id')
    )
    if query:
        customers_qs = customers_qs.filter(
            Q(username__icontains=query)
            | Q(email__icontains=query)
            | Q(userprofile__phone_number__icontains=query)
        )

    payload = []
    for cust in customers_qs:
        profile = getattr(cust, 'userprofile', None)
        orders = list(cust.order_set.all().order_by('-created_at'))
        total_spent = sum((o.total_amount for o in orders), Decimal('0.00'))
        latest_address = next((o.shipping_address for o in orders if o.shipping_address), '')
        payload.append({
            'id': cust.pk,
            'username': cust.username,
            'email': cust.email,
            'phone_number': profile.phone_number if profile else '',
            'customer_tier': profile.customer_tier if profile else UserProfile.TIER_STANDARD,
            'is_seller': bool(profile.is_seller) if profile else False,
            'is_blocked': bool(profile.is_blocked) if profile else False,
            'is_active': cust.is_active,
            'email_verified': bool(profile.email_verified) if profile else False,
            'orders_count': len(orders),
            'total_spent': f'{total_spent:.2f}',
            'latest_address': latest_address,
            'date_joined': cust.date_joined,
            'recent_orders': [
                {
                    'id': o.pk,
                    'tracking_number': o.tracking_number,
                    'status': o.status,
                    'status_label': o.get_status_display(),
                    'total_amount': f'{o.total_amount:.2f}',
                    'created_at': o.created_at,
                }
                for o in orders[:5]
            ],
        })

    return Response(payload)


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def admin_customer_moderate(req, pk):
    denied = require_admin_perm(req, 'can_manage_customers')
    if denied:
        return denied

    cust = User.objects.filter(pk=pk, is_staff=False).first()
    if cust is None:
        return Response({'error': 'Customer account not found.'}, status=status.HTTP_404_NOT_FOUND)

    profile, _ = UserProfile.objects.get_or_create(user=cust)
    action = (req.data.get('action') or '').strip()

    if action == 'send_reset':
        if not can_send_email():
            return Response(
                {'error': 'SMTP email is not configured on the server.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        sent = send_password_reset_email(cust, req)
        return Response(
            {'message': f'Password reset link sent to {cust.email}.'}
            if sent
            else {'error': 'Failed to dispatch reset email.'},
            status=status.HTTP_200_OK if sent else status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    if action == 'set_password':
        new_pw = req.data.get('new_password') or ''
        try:
            validate_password(new_pw, user=cust)
        except DjangoValidationError as err:
            return Response({'error': ' '.join(err.messages)}, status=status.HTTP_400_BAD_REQUEST)
        cust.set_password(new_pw)
        cust.save(update_fields=['password'])
        return Response({'message': f'Password updated for {cust.username}.'})

    if 'customer_tier' in req.data:
        tier = req.data['customer_tier']
        if tier not in dict(UserProfile.TIER_CHOICES):
            return Response({'error': 'Invalid customer tier.'}, status=status.HTTP_400_BAD_REQUEST)
        profile.customer_tier = tier

    if 'is_blocked' in req.data:
        blocked = bool(req.data['is_blocked'])
        profile.is_blocked = blocked
        cust.is_active = not blocked
        cust.save(update_fields=['is_active'])

    profile.save()
    return Response({
        'id': cust.pk,
        'username': cust.username,
        'customer_tier': profile.customer_tier,
        'is_blocked': profile.is_blocked,
        'is_active': cust.is_active,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_crm_feedback(req):
    denied = require_admin_perm(req, 'can_manage_customers')
    if denied:
        return denied

    reviews = ProductReview.objects.select_related('product', 'user').order_by('-created_at', '-id')
    inquiries = SupportInquiry.objects.select_related('user').order_by('-created_at', '-id')
    return Response({
        'reviews': ProductReviewSerializer(reviews, many=True).data,
        'inquiries': SupportInquirySerializer(inquiries, many=True).data,
    })


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def admin_review_detail(req, pk):
    denied = require_admin_perm(req, 'can_manage_customers')
    if denied:
        return denied

    review = ProductReview.objects.select_related('product', 'user').filter(pk=pk).first()
    if review is None:
        return Response({'error': 'Review not found.'}, status=status.HTTP_404_NOT_FOUND)

    if req.method == 'DELETE':
        review.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    if 'is_approved' in req.data:
        review.is_approved = bool(req.data['is_approved'])
    if 'admin_reply' in req.data:
        review.admin_reply = (req.data.get('admin_reply') or '').strip()
    review.save()
    return Response(ProductReviewSerializer(review).data)


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def admin_inquiry_detail(req, pk):
    denied = require_admin_perm(req, 'can_manage_customers')
    if denied:
        return denied

    inquiry = SupportInquiry.objects.select_related('user').filter(pk=pk).first()
    if inquiry is None:
        return Response({'error': 'Support inquiry not found.'}, status=status.HTTP_404_NOT_FOUND)

    if 'status' in req.data:
        next_status = req.data['status']
        if next_status not in dict(SupportInquiry.STATUS_CHOICES):
            return Response({'error': 'Invalid inquiry status.'}, status=status.HTTP_400_BAD_REQUEST)
        inquiry.status = next_status
    if 'admin_reply' in req.data:
        inquiry.admin_reply = (req.data.get('admin_reply') or '').strip()
    inquiry.save()
    return Response(SupportInquirySerializer(inquiry).data)


# ---------------------------------------------------------------------------
# SECTION 4: SALES, MARKETING & PROMOTIONS
# ---------------------------------------------------------------------------

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def admin_coupons(req):
    denied = require_admin_perm(req, 'can_manage_marketing')
    if denied:
        return denied

    if req.method == 'GET':
        return Response(CouponSerializer(Coupon.objects.order_by('-created_at'), many=True).data)

    serializer = CouponSerializer(data=req.data)
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err)}, status=status.HTTP_400_BAD_REQUEST)
    coupon = serializer.save()
    return Response(CouponSerializer(coupon).data, status=status.HTTP_201_CREATED)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def admin_coupon_detail(req, pk):
    denied = require_admin_perm(req, 'can_manage_marketing')
    if denied:
        return denied

    coupon = Coupon.objects.filter(pk=pk).first()
    if coupon is None:
        return Response({'error': 'Coupon not found.'}, status=status.HTTP_404_NOT_FOUND)

    if req.method == 'DELETE':
        coupon.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    serializer = CouponSerializer(coupon, data=req.data, partial=True)
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err)}, status=status.HTTP_400_BAD_REQUEST)
    return Response(CouponSerializer(serializer.save()).data)


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def admin_flash_sales(req):
    denied = require_admin_perm(req, 'can_manage_marketing')
    if denied:
        return denied

    if req.method == 'GET':
        sales = FlashSale.objects.select_related('category').order_by('-created_at')
        return Response(FlashSaleSerializer(sales, many=True).data)

    serializer = FlashSaleSerializer(data=req.data)
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err)}, status=status.HTTP_400_BAD_REQUEST)
    sale = serializer.save()
    return Response(FlashSaleSerializer(sale).data, status=status.HTTP_201_CREATED)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def admin_flash_sale_detail(req, pk):
    denied = require_admin_perm(req, 'can_manage_marketing')
    if denied:
        return denied

    sale = FlashSale.objects.filter(pk=pk).first()
    if sale is None:
        return Response({'error': 'Flash sale not found.'}, status=status.HTTP_404_NOT_FOUND)

    if req.method == 'DELETE':
        sale.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    serializer = FlashSaleSerializer(sale, data=req.data, partial=True)
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err)}, status=status.HTTP_400_BAD_REQUEST)
    return Response(FlashSaleSerializer(serializer.save()).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_abandoned_carts(req):
    denied = require_admin_perm(req, 'can_manage_marketing')
    if denied:
        return denied

    carts = (
        Cart.objects.select_related('user')
        .prefetch_related('item__product')
        .filter(item__isnull=False)
        .distinct()
        .order_by('-created_at')
    )
    data = []
    for cart in carts:
        if not cart.user_id:
            continue
        items = list(cart.item.all())
        data.append({
            'cart_id': cart.pk,
            'username': cart.user.username,
            'email': cart.user.email,
            'items_count': sum(i.quantity for i in items),
            'cart_total': f'{cart.total:.2f}',
            'created_at': cart.created_at,
            'items': [
                {'name': i.product.name, 'quantity': i.quantity, 'price': f'{i.product.price:.2f}'}
                for i in items
            ],
        })
    return Response(data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def admin_abandoned_cart_remind(req, cart_id):
    denied = require_admin_perm(req, 'can_manage_marketing')
    if denied:
        return denied

    cart = Cart.objects.select_related('user').prefetch_related('item__product').filter(pk=cart_id).first()
    if cart is None or not cart.user or not cart.user.email:
        return Response({'error': 'Cart or customer email not found.'}, status=status.HTTP_404_NOT_FOUND)
    if not can_send_email():
        return Response({'error': 'Email delivery is not configured.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

    items_list = ', '.join(f'{i.quantity}x {i.product.name}' for i in cart.item.all())
    sent = dispatch_email(
        subject='You left items in your LoyalKart bag',
        plain_body=(
            f'Hi {cart.user.username},\n\n'
            f'Your items ({items_list}) are still waiting in your bag! '
            f'Complete checkout anytime at {settings.FRONTEND_URL}/#/cart.\n'
        ),
        recipient_list=[cart.user.email],
    )
    if not sent:
        return Response(
            {'error': 'Failed to dispatch abandoned cart reminder.'},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return Response({'message': f'Reminder sent to {cart.user.email}.'})


# ---------------------------------------------------------------------------
# SECTION 5: ANALYTICS & REPORTING
# ---------------------------------------------------------------------------

def _analytics_orders_queryset(req):
    qs = Order.objects.exclude(status=Order.STATUS_CANCELLED).prefetch_related('item__product')
    start_str = (req.GET.get('start_date') or '').strip()
    end_str = (req.GET.get('end_date') or '').strip()
    if start_str:
        try:
            start_dt = datetime.strptime(start_str, '%Y-%m-%d').date()
            qs = qs.filter(created_at__date__gte=start_dt)
        except ValueError:
            pass
    if end_str:
        try:
            end_dt = datetime.strptime(end_str, '%Y-%m-%d').date()
            qs = qs.filter(created_at__date__lte=end_dt)
        except ValueError:
            pass
    return qs


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_analytics_dashboard(req):
    denied = require_admin_perm(req, 'can_view_analytics')
    if denied:
        return denied

    orders = list(_analytics_orders_queryset(req).order_by('created_at'))
    store_cfg = StoreSettings.get_solo()
    tax_rate = Decimal(str(store_cfg.tax_rate_percent or 0)) / Decimal('100')

    total_revenue = sum((o.total_amount for o in orders), Decimal('0.00'))
    order_count = len(orders)
    avg_order_value = (total_revenue / order_count) if order_count else Decimal('0.00')
    tax_collected = sum(
        (
            o.tax_amount if o.tax_amount > 0 else (o.total_amount * tax_rate / (Decimal('1') + tax_rate))
            for o in orders
        ),
        Decimal('0.00'),
    )
    net_profit = (total_revenue - tax_collected) * Decimal('0.32')

    active_carts = Cart.objects.filter(item__isnull=False).distinct().count()
    conversion_denom = order_count + active_carts
    conversion_rate = (Decimal(order_count) / Decimal(conversion_denom) * 100) if conversion_denom else Decimal('0.00')

    product_sales = {}
    daily_map = {}
    for o in orders:
        day_key = o.created_at.strftime('%Y-%m-%d')
        entry = daily_map.setdefault(day_key, {'date': day_key, 'revenue': Decimal('0.00'), 'orders': 0})
        entry['revenue'] += o.total_amount
        entry['orders'] += 1
        for item in o.item.all():
            item_key = item.product_id if item.product_id else f'deleted:{item.product_name}'
            item_label = item.product.name if item.product_id else (item.product_name or 'Deleted Product')
            ps = product_sales.setdefault(
                item_key,
                {'id': item.product_id, 'name': item_label, 'units': 0, 'revenue': Decimal('0.00')},
            )
            ps['units'] += item.quantity
            ps['revenue'] += item.price * item.quantity

    top_products = sorted(product_sales.values(), key=lambda x: (-x['units'], -x['revenue']))[:5]
    all_products = list(Product.objects.all())
    slow_moving = sorted(
        [
            {
                'id': p.pk,
                'name': p.name,
                'stock': p.stock,
                'units_sold': product_sales.get(p.pk, {}).get('units', 0),
                'views': p.views_count,
            }
            for p in all_products
            if p.stock > 0
        ],
        key=lambda x: (x['units_sold'], x['views']),
    )[:5]
    most_viewed = sorted(
        [{'id': p.pk, 'name': p.name, 'views': p.views_count, 'stock': p.stock} for p in all_products],
        key=lambda x: -x['views'],
    )[:5]

    return Response({
        'summary': {
            'total_revenue': f'{total_revenue:.2f}',
            'net_profit': f'{net_profit:.2f}',
            'total_orders': order_count,
            'average_order_value': f'{avg_order_value:.2f}',
            'conversion_rate': f'{conversion_rate:.1f}',
            'tax_collected': f'{tax_collected:.2f}',
            'tax_rate_percent': str(store_cfg.tax_rate_percent),
        },
        'daily_series': [
            {'date': d['date'], 'revenue': float(d['revenue']), 'orders': d['orders']}
            for d in daily_map.values()
        ],
        'top_products': [
            {'id': p['id'], 'name': p['name'], 'units': p['units'], 'revenue': f"{p['revenue']:.2f}"}
            for p in top_products
        ],
        'slow_moving_products': slow_moving,
        'most_viewed_products': most_viewed,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def admin_analytics_export_csv(req):
    denied = require_admin_perm(req, 'can_view_analytics')
    if denied:
        return denied

    orders = _analytics_orders_queryset(req).select_related('user').order_by('-created_at')
    store_cfg = StoreSettings.get_solo()
    tax_rate = Decimal(str(store_cfg.tax_rate_percent or 0)) / Decimal('100')

    response = HttpResponse(content_type='text/csv')
    response['Content-Disposition'] = 'attachment; filename="loyalkart-tax-financial-report.csv"'
    writer = csv.writer(response)
    writer.writerow(['Order ID', 'Date', 'Customer', 'Status', 'Coupon', 'Discount', 'Tax (GST/VAT)', 'Total'])
    for o in orders:
        tax = o.tax_amount if o.tax_amount > 0 else (o.total_amount * tax_rate / (Decimal('1') + tax_rate))
        writer.writerow([
            o.pk,
            o.created_at.strftime('%Y-%m-%d %H:%M'),
            o.user.username if o.user else o.shipping_name,
            o.get_status_display(),
            o.coupon_code or '-',
            f'{o.discount_amount:.2f}',
            f'{tax:.2f}',
            f'{o.total_amount:.2f}',
        ])
    return response


# ---------------------------------------------------------------------------
# SECTION 6: WEBSITE CONTENT, STORE SETTINGS & STAFF PERMISSIONS
# ---------------------------------------------------------------------------

@api_view(['GET'])
@permission_classes([AllowAny])
def public_store_config(req):
    cfg = StoreSettings.get_solo()
    now = timezone.now()
    active_flash = FlashSale.objects.select_related('category').filter(
        is_active=True,
        starts_at__lte=now,
        ends_at__gte=now,
    ).order_by('-discount_percent').first()
    data = StoreSettingsSerializer(cfg).data
    data['active_flash_sale'] = FlashSaleSerializer(active_flash).data if active_flash else None
    return Response(data)


@api_view(['GET', 'PUT', 'PATCH'])
@permission_classes([IsAuthenticated])
def admin_store_settings(req):
    denied = require_admin_perm(req, 'can_manage_settings')
    if denied:
        return denied

    cfg = StoreSettings.get_solo()
    if req.method == 'GET':
        return Response(StoreSettingsSerializer(cfg).data)

    serializer = StoreSettingsSerializer(cfg, data=req.data, partial=True)
    if not serializer.is_valid():
        first_err = next(iter(serializer.errors.values()))[0]
        return Response({'error': str(first_err)}, status=status.HTTP_400_BAD_REQUEST)
    return Response(StoreSettingsSerializer(serializer.save()).data)


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def admin_staff_list(req):
    denied = require_admin_perm(req, 'can_manage_settings')
    if denied:
        return denied

    if req.method == 'GET':
        staff_users = User.objects.filter(is_staff=True).order_by('-is_superuser', 'username')
        result = []
        for u in staff_users:
            perm, _ = StaffPermission.objects.get_or_create(
                user=u,
                defaults={'role_label': 'Super Admin' if u.is_superuser else 'Store Manager'},
            )
            serialized = StaffPermissionSerializer(perm).data
            serialized['is_superuser'] = u.is_superuser
            result.append(serialized)
        return Response(result)

    username = (req.data.get('username') or '').strip()
    email = (req.data.get('email') or '').strip().lower()
    password = req.data.get('password') or ''
    if not username or not email or not password:
        return Response(
            {'error': 'Username, email, and password are required.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if User.objects.filter(username__iexact=username).exists():
        return Response({'error': 'Username already exists.'}, status=status.HTTP_400_BAD_REQUEST)
    if User.objects.filter(email__iexact=email).exists():
        return Response({'error': 'Email already exists.'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        validate_password(password, user=User(username=username, email=email))
    except DjangoValidationError as err:
        return Response({'error': ' '.join(err.messages)}, status=status.HTTP_400_BAD_REQUEST)

    with transaction.atomic():
        staff_user = User.objects.create_user(
            username=username,
            email=email,
            password=password,
            is_staff=True,
        )
        UserProfile.objects.get_or_create(user=staff_user, defaults={'email_verified': True})
        perm = StaffPermission.objects.create(
            user=staff_user,
            role_label=(req.data.get('role_label') or 'Warehouse Staff').strip(),
            can_manage_products=bool(req.data.get('can_manage_products', False)),
            can_manage_orders=bool(req.data.get('can_manage_orders', True)),
            can_manage_customers=bool(req.data.get('can_manage_customers', False)),
            can_manage_marketing=bool(req.data.get('can_manage_marketing', False)),
            can_view_analytics=bool(req.data.get('can_view_analytics', False)),
            can_manage_settings=bool(req.data.get('can_manage_settings', False)),
        )

    return Response(StaffPermissionSerializer(perm).data, status=status.HTTP_201_CREATED)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def admin_staff_detail(req, pk):
    denied = require_admin_perm(req, 'can_manage_settings')
    if denied:
        return denied

    perm = StaffPermission.objects.select_related('user').filter(pk=pk).first()
    if perm is None:
        return Response({'error': 'Staff member not found.'}, status=status.HTTP_404_NOT_FOUND)
    if perm.user.is_superuser and req.method == 'DELETE':
        return Response({'error': 'Cannot remove a superuser.'}, status=status.HTTP_400_BAD_REQUEST)

    if req.method == 'DELETE':
        perm.user.is_active = False
        perm.user.is_staff = False
        perm.user.save(update_fields=['is_active', 'is_staff'])
        perm.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    serializer = StaffPermissionSerializer(perm, data=req.data, partial=True)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    return Response(StaffPermissionSerializer(serializer.save()).data)


# ---------------------------------------------------------------------------
# STOREFRONT HELPERS: PUBLIC COUPON CHECK, REVIEWS & INQUIRIES
# ---------------------------------------------------------------------------

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def validate_coupon_code(req):
    code = (req.data.get('code') or '').strip().upper()
    subtotal = Decimal(str(req.data.get('subtotal') or '0'))
    coupon = Coupon.objects.filter(code=code, is_active=True).first()
    if coupon is None:
        return Response({'error': 'Invalid or inactive promo code.'}, status=status.HTTP_400_BAD_REQUEST)
    if coupon.expires_at and coupon.expires_at < timezone.now():
        return Response({'error': 'This promo code has expired.'}, status=status.HTTP_400_BAD_REQUEST)
    if subtotal < coupon.min_order_amount:
        return Response(
            {'error': f'Minimum order of ${coupon.min_order_amount:.2f} required for {coupon.code}.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    discount = Decimal('0.00')
    if coupon.discount_type == Coupon.TYPE_PERCENT:
        discount = (subtotal * coupon.discount_value / Decimal('100')).quantize(Decimal('0.01'))
    elif coupon.discount_type == Coupon.TYPE_FIXED:
        discount = min(subtotal, coupon.discount_value)
    elif coupon.discount_type == Coupon.TYPE_BOGO:
        discount = (subtotal * Decimal('0.50')).quantize(Decimal('0.01'))

    return Response({
        'code': coupon.code,
        'discount_type': coupon.discount_type,
        'discount_amount': f'{discount:.2f}',
        'free_shipping': coupon.discount_type == Coupon.TYPE_FREE_SHIPPING,
    })


@api_view(['GET', 'POST'])
@permission_classes([AllowAny])
def product_reviews_endpoint(req, product_pk):
    product = Product.objects.filter(pk=product_pk).first()
    if product is None:
        return Response({'error': 'Product not found.'}, status=status.HTTP_404_NOT_FOUND)

    if req.method == 'GET':
        reviews = ProductReview.objects.select_related('user').filter(product=product, is_approved=True)
        return Response(ProductReviewSerializer(reviews, many=True).data)

    if not req.user.is_authenticated:
        return Response({'error': 'Sign in to submit a review.'}, status=status.HTTP_401_UNAUTHORIZED)

    serializer = ProductReviewSerializer(data={**req.data, 'product': product.pk})
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    review = serializer.save(user=req.user, product=product)
    return Response(ProductReviewSerializer(review).data, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@permission_classes([AllowAny])
def submit_support_inquiry(req):
    serializer = SupportInquirySerializer(data=req.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    user = req.user if req.user.is_authenticated else None
    inquiry = serializer.save(
        user=user,
        status=SupportInquiry.STATUS_OPEN,
        admin_reply='',
    )
    return Response(SupportInquirySerializer(inquiry).data, status=status.HTTP_201_CREATED)
