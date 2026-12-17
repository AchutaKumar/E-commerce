from decimal import Decimal
import re

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken

from .models import (
    Cart,
    CartItem,
    Category,
    Coupon,
    DeliveryAddress,
    FlashSale,
    Order,
    OrderItem,
    OrderNotification,
    OrderStatusHistory,
    Product,
    ProductReview,
    ProductVariation,
    ReturnRequest,
    SellerNotification,
    StaffPermission,
    StoreSettings,
    SupportInquiry,
    UserProfile,
)
from .services import decode_uid_to_user, email_verification_token, verify_email_otp_code


def _validate_phone_value(value):
    phone = (value or '').strip()
    if not re.fullmatch(r'\+?[0-9][0-9\s().-]*', phone):
        raise serializers.ValidationError('Enter a valid phone number.')

    digits = re.sub(r'\D', '', phone)
    if not 10 <= len(digits) <= 15:
        raise serializers.ValidationError('Enter a phone number with 10 to 15 digits.')
    return phone


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ['id', 'name', 'slug']


class AdminCategorySerializer(serializers.ModelSerializer):
    parent_name = serializers.CharField(source='parent.name', read_only=True, default='')

    class Meta:
        model = Category
        fields = ['id', 'name', 'slug', 'parent', 'parent_name', 'collection_tag']


class ProductVariationSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductVariation
        fields = ['id', 'product', 'sku', 'size', 'color', 'material', 'price_adjustment', 'stock']
        extra_kwargs = {'product': {'required': False}}


class ProductSerializer(serializers.ModelSerializer):
    category = CategorySerializer(read_only=True)
    image = serializers.SerializerMethodField()
    seller_username = serializers.SerializerMethodField()
    seller_store_name = serializers.SerializerMethodField()
    variations = ProductVariationSerializer(many=True, read_only=True)

    class Meta:
        model = Product
        fields = [
            'id',
            'category',
            'seller',
            'seller_username',
            'seller_store_name',
            'name',
            'description',
            'price',
            'stock',
            'low_stock_threshold',
            'hide_when_out_of_stock',
            'image',
            'video_url',
            'tags',
            'views_count',
            'variations',
            'created_at',
        ]

    def get_image(self, obj):
        if obj.image:
            return obj.image.url if hasattr(obj.image, 'url') else str(obj.image)
        return None

    def get_seller_username(self, obj):
        return obj.seller.username if obj.seller_id else ''

    def get_seller_store_name(self, obj):
        if not obj.seller_id:
            return ''
        profile = getattr(obj.seller, 'userprofile', None)
        if profile and profile.store_name:
            return profile.store_name
        return obj.seller.username


class CartItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)
    product_price = serializers.DecimalField(source='product.price', max_digits=10, decimal_places=2, read_only=True)
    product_image = serializers.ImageField(source='product.image', read_only=True)
    product_stock = serializers.IntegerField(source='product.stock', read_only=True)

    class Meta:
        model = CartItem
        fields = ['id', 'product', 'quantity', 'product_name', 'product_price', 'product_image', 'product_stock']


class CartSerializer(serializers.ModelSerializer):
    item = CartItemSerializer(many=True, read_only=True)
    total = serializers.ReadOnlyField()

    class Meta:
        model = Cart
        fields = ['id', 'user', 'created_at', 'item', 'total']


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ['id', 'username', 'email']


class UserRegistrationSerializer(serializers.ModelSerializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField(required=True)
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    password2 = serializers.CharField(write_only=True, trim_whitespace=False)
    phone_number = serializers.CharField(
        write_only=True, required=False, allow_blank=True, max_length=20
    )
    is_seller = serializers.BooleanField(write_only=True, required=False, default=False)
    store_name = serializers.CharField(
        write_only=True, required=False, allow_blank=True, max_length=120
    )

    class Meta:
        model = User
        fields = [
            'username',
            'email',
            'password',
            'password2',
            'phone_number',
            'is_seller',
            'store_name',
        ]

    def validate_username(self, value):
        username = value.strip()
        if len(username) < 3:
            raise serializers.ValidationError('Username must be at least 3 characters long.')
        if not re.fullmatch(r'[A-Za-z0-9_.@+-]+', username):
            raise serializers.ValidationError(
                'Username may only contain letters, numbers, and @/./+/-/_ characters.'
            )
        if User.objects.filter(username__iexact=username).exists():
            raise serializers.ValidationError('Username is already taken.')
        return username

    def validate_email(self, value):
        email = value.strip().lower()
        if not email:
            raise serializers.ValidationError('A valid email address is required.')
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError('Email is already registered.')
        return email

    def validate_phone_number(self, value):
        if not value or not value.strip():
            return ''
        return _validate_phone_value(value)

    def validate(self, data):
        if data.get('password') != data.get('password2'):
            raise serializers.ValidationError({"password": "Passwords do not match."})

        candidate = User(
            username=data.get('username', ''),
            email=data.get('email', ''),
        )
        try:
            validate_password(data['password'], user=candidate)
        except DjangoValidationError as error:
            raise serializers.ValidationError({'password': error.messages}) from error

        return data

    def create(self, validated_data):
        phone_number = validated_data.pop('phone_number', '')
        is_seller = bool(validated_data.pop('is_seller', False))
        store_name = validated_data.pop('store_name', '').strip()
        validated_data.pop('password2')
        require_verified = bool(
            getattr(settings, 'REQUIRE_EMAIL_VERIFICATION', False)
            and getattr(settings, 'EMAIL_HOST', '')
        )
        with transaction.atomic():
            user = User.objects.create_user(
                **validated_data,
                is_active=not require_verified,
            )
            UserProfile.objects.create(
                user=user,
                phone_number=phone_number,
                is_seller=is_seller,
                store_name=store_name if is_seller else '',
                email_verified=False,
            )
        return user


def get_staff_permissions_dict(user):
    if not user or not user.is_staff:
        return None
    if user.is_superuser:
        return {
            'role_label': 'Super Admin',
            'can_manage_products': True,
            'can_manage_orders': True,
            'can_manage_customers': True,
            'can_manage_marketing': True,
            'can_view_analytics': True,
            'can_manage_settings': True,
        }
    perm = StaffPermission.objects.filter(user=user).first()
    if perm is None:
        return {
            'role_label': 'Store Admin',
            'can_manage_products': True,
            'can_manage_orders': True,
            'can_manage_customers': True,
            'can_manage_marketing': True,
            'can_view_analytics': True,
            'can_manage_settings': True,
        }
    return {
        'role_label': perm.role_label,
        'can_manage_products': perm.can_manage_products,
        'can_manage_orders': perm.can_manage_orders,
        'can_manage_customers': perm.can_manage_customers,
        'can_manage_marketing': perm.can_manage_marketing,
        'can_view_analytics': perm.can_view_analytics,
        'can_manage_settings': perm.can_manage_settings,
    }


class UserProfileSerializer(serializers.ModelSerializer):
    is_staff = serializers.BooleanField(read_only=True)
    is_superuser = serializers.BooleanField(read_only=True)
    is_seller = serializers.BooleanField(source='userprofile.is_seller', read_only=True)
    email_verified = serializers.BooleanField(source='userprofile.email_verified', read_only=True)
    permissions = serializers.SerializerMethodField()
    store_name = serializers.CharField(
        source='userprofile.store_name',
        required=False,
        allow_blank=True,
        max_length=120,
    )
    phone_number = serializers.CharField(
        source='userprofile.phone_number',
        required=False,
        allow_blank=True,
        max_length=20,
    )

    class Meta:
        model = User
        fields = [
            'username',
            'email',
            'is_staff',
            'is_superuser',
            'is_seller',
            'email_verified',
            'permissions',
            'store_name',
            'phone_number',
        ]

    def get_permissions(self, obj):
        return get_staff_permissions_dict(obj)

    def validate_email(self, value):
        email = value.strip().lower()
        if not email:
            raise serializers.ValidationError('A valid email address is required.')
        qs = User.objects.filter(email__iexact=email)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError('Email is already registered.')
        return email

    def validate_phone_number(self, value):
        if not value or not value.strip():
            return ''
        return _validate_phone_value(value)

    def update(self, instance, validated_data):
        profile_data = validated_data.pop('userprofile', {})
        previous_email = (instance.email or '').strip().lower()

        with transaction.atomic():
            for field, value in validated_data.items():
                setattr(instance, field, value)
            instance.save()

            profile, _ = UserProfile.objects.get_or_create(user=instance)
            updated_fields = []
            new_email = (instance.email or '').strip().lower()
            if 'email' in validated_data and new_email != previous_email and profile.email_verified:
                profile.email_verified = False
                updated_fields.append('email_verified')

            if 'phone_number' in profile_data:
                profile.phone_number = profile_data['phone_number']
                updated_fields.append('phone_number')
            if 'store_name' in profile_data:
                profile.store_name = profile_data['store_name'].strip()
                profile.is_seller = True
                updated_fields.extend(['store_name', 'is_seller'])
            if updated_fields:
                profile.save(update_fields=list(dict.fromkeys(updated_fields)))

        return instance


class CartAddSerializer(serializers.Serializer):
    product_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1, default=1)


class CartUpdateSerializer(serializers.Serializer):
    item_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=0)


class CartRemoveSerializer(serializers.Serializer):
    item_id = serializers.IntegerField(min_value=1)


class DeliveryAddressSerializer(serializers.ModelSerializer):
    address_type_label = serializers.CharField(source='get_address_type_display', read_only=True)
    formatted_address = serializers.SerializerMethodField()
    alternate_mobile_number = serializers.CharField(max_length=20, required=False, allow_blank=True, default='')
    landmark = serializers.CharField(max_length=180, required=False, allow_blank=True, default='')
    is_default = serializers.BooleanField(required=False, default=False)

    class Meta:
        model = DeliveryAddress
        fields = [
            'id',
            'full_name',
            'mobile_number',
            'alternate_mobile_number',
            'house_flat_building',
            'apartment_society',
            'street_road',
            'area_locality',
            'landmark',
            'country',
            'state',
            'city',
            'district',
            'pin_code',
            'address_type',
            'address_type_label',
            'is_default',
            'formatted_address',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'address_type_label', 'formatted_address', 'created_at', 'updated_at']

    def get_formatted_address(self, obj):
        return obj.format_full_address()

    def validate_mobile_number(self, value):
        return _validate_phone_value(value)

    def validate_alternate_mobile_number(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            return ''
        return _validate_phone_value(cleaned)

    def validate_pin_code(self, value):
        pin = (value or '').strip()
        if not re.fullmatch(r'[A-Za-z0-9\s-]{4,12}', pin) or len(re.sub(r'\D', '', pin)) < 4:
            raise serializers.ValidationError('Enter a valid PIN / Postal Code.')
        return pin

    def validate(self, attrs):
        required_text_fields = [
            'full_name',
            'house_flat_building',
            'apartment_society',
            'street_road',
            'area_locality',
            'country',
            'state',
            'city',
            'district',
        ]
        for field in required_text_fields:
            if field in attrs:
                cleaned = (attrs[field] or '').strip()
                if not cleaned:
                    raise serializers.ValidationError({field: 'This field cannot be blank.'})
                attrs[field] = cleaned
        if 'landmark' in attrs:
            attrs['landmark'] = (attrs['landmark'] or '').strip()
        return attrs


class CheckoutSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    address = serializers.CharField(max_length=1000)
    phone = serializers.CharField(max_length=20)
    payment_method = serializers.ChoiceField(
        choices=[('COD', 'Cash on Delivery'), ('credit', 'Online Card Payment')]
    )

    def validate_phone(self, value):
        return _validate_phone_value(value)


class OrderItemDetailSerializer(serializers.ModelSerializer):
    product_name = serializers.SerializerMethodField()
    product_image = serializers.SerializerMethodField()
    subtotal = serializers.SerializerMethodField()

    class Meta:
        model = OrderItem
        fields = ['id', 'product', 'product_name', 'product_image', 'quantity', 'price', 'subtotal']

    def get_product_name(self, obj):
        if obj.product_id:
            return obj.product.name
        return obj.product_name or 'Deleted Product'

    def get_product_image(self, obj):
        if obj.product and obj.product.image:
            return obj.product.image.url if hasattr(obj.product.image, 'url') else str(obj.product.image)
        return None

    def get_subtotal(self, obj):
        return f"{(obj.price * obj.quantity):.2f}"


class OrderStatusHistorySerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = OrderStatusHistory
        fields = ['id', 'status', 'status_label', 'note', 'location', 'created_at']


class OrderSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source='get_status_display', read_only=True)
    items = OrderItemDetailSerializer(source='item', many=True, read_only=True)
    status_history = OrderStatusHistorySerializer(many=True, read_only=True)
    customer_username = serializers.CharField(source='user.username', read_only=True, default='')

    class Meta:
        model = Order
        fields = [
            'id',
            'tracking_number',
            'status',
            'status_label',
            'carrier',
            'estimated_delivery',
            'total_amount',
            'coupon_code',
            'discount_amount',
            'shipping_fee',
            'tax_amount',
            'shipping_name',
            'shipping_address',
            'phone_number',
            'payment_method',
            'customer_username',
            'created_at',
            'updated_at',
            'items',
            'status_history',
        ]


class OrderStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Order.STATUS_CHOICES)
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default='')
    location = serializers.CharField(max_length=120, required=False, allow_blank=True, default='')
    carrier = serializers.CharField(max_length=80, required=False, allow_blank=True)
    estimated_delivery = serializers.DateField(required=False, allow_null=True)


class SellerOrderStatusUpdateSerializer(OrderStatusUpdateSerializer):
    SELLER_STATUS_CHOICES = [
        (Order.STATUS_PENDING, 'Order Placed'),
        (Order.STATUS_PROCESSING, 'Processing'),
        (Order.STATUS_SHIPPED, 'Shipped'),
    ]
    status = serializers.ChoiceField(
        choices=SELLER_STATUS_CHOICES,
        error_messages={'invalid_choice': 'Sellers can only update order status up to Shipped.'},
    )


class OrderNotificationSerializer(serializers.ModelSerializer):
    order_id = serializers.IntegerField(source='order.pk', read_only=True)
    tracking_number = serializers.CharField(source='order.tracking_number', read_only=True)
    status_label = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = OrderNotification
        fields = [
            'id',
            'order_id',
            'tracking_number',
            'status',
            'status_label',
            'title',
            'message',
            'is_read',
            'created_at',
        ]


class SellerOrderSerializer(OrderSerializer):
    seller_items = serializers.SerializerMethodField()
    seller_subtotal = serializers.SerializerMethodField()

    class Meta(OrderSerializer.Meta):
        fields = OrderSerializer.Meta.fields + ['seller_items', 'seller_subtotal']

    def _filtered_items(self, obj):
        seller = self.context.get('seller')
        if seller is None:
            return list(obj.item.all())
        return [item for item in obj.item.all() if item.product_id and item.product.seller_id == seller.id]

    def get_seller_items(self, obj):
        return OrderItemDetailSerializer(self._filtered_items(obj), many=True).data

    def get_seller_subtotal(self, obj):
        total = sum(
            (item.price * item.quantity for item in self._filtered_items(obj)),
            Decimal('0.00'),
        )
        return f'{total:.2f}'


class SellerNotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = SellerNotification
        fields = ['id', 'product_name', 'reason', 'deleted_by', 'is_read', 'created_at']


class ProductCreateSerializer(serializers.ModelSerializer):
    category = serializers.PrimaryKeyRelatedField(queryset=Category.objects.all())
    price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        min_value=Decimal('0.01'),
    )
    stock = serializers.IntegerField(min_value=0, required=False, default=10)
    low_stock_threshold = serializers.IntegerField(min_value=0, required=False, default=5)
    hide_when_out_of_stock = serializers.BooleanField(required=False, default=False)
    image = serializers.ImageField(required=False, allow_null=True)
    video_url = serializers.URLField(required=False, allow_blank=True, default='')
    tags = serializers.CharField(max_length=255, required=False, allow_blank=True, default='')

    class Meta:
        model = Product
        fields = [
            'id',
            'name',
            'description',
            'price',
            'stock',
            'low_stock_threshold',
            'hide_when_out_of_stock',
            'image',
            'video_url',
            'tags',
            'category',
        ]

    def validate_image(self, image):
        if image and image.size > 10 * 1024 * 1024:
            raise serializers.ValidationError('Image must be 10 MB or smaller.')
        return image


class ProductUpdateSerializer(ProductCreateSerializer):
    stock = serializers.IntegerField(min_value=0, required=False)
    low_stock_threshold = serializers.IntegerField(min_value=0, required=False)
    hide_when_out_of_stock = serializers.BooleanField(required=False)
    video_url = serializers.URLField(required=False, allow_blank=True)
    tags = serializers.CharField(max_length=255, required=False, allow_blank=True)


class ReturnRequestSerializer(serializers.ModelSerializer):
    order_tracking = serializers.CharField(source='order.tracking_number', read_only=True)
    order_total = serializers.DecimalField(source='order.total_amount', max_digits=10, decimal_places=2, read_only=True)
    customer_username = serializers.CharField(source='order.user.username', read_only=True, default='')

    class Meta:
        model = ReturnRequest
        fields = [
            'id',
            'order',
            'order_tracking',
            'order_total',
            'customer_username',
            'reason',
            'status',
            'refund_amount',
            'restocked',
            'admin_note',
            'created_at',
            'updated_at',
        ]


class ProductReviewSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='product.name', read_only=True)
    username = serializers.CharField(source='user.username', read_only=True)

    class Meta:
        model = ProductReview
        fields = [
            'id',
            'product',
            'product_name',
            'user',
            'username',
            'rating',
            'comment',
            'is_approved',
            'admin_reply',
            'created_at',
        ]
        read_only_fields = ['user']


class SupportInquirySerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True, default='')

    class Meta:
        model = SupportInquiry
        fields = [
            'id',
            'user',
            'username',
            'name',
            'email',
            'subject',
            'message',
            'status',
            'admin_reply',
            'created_at',
        ]
        read_only_fields = ['user']


class CouponSerializer(serializers.ModelSerializer):
    class Meta:
        model = Coupon
        fields = [
            'id',
            'code',
            'discount_type',
            'discount_value',
            'min_order_amount',
            'is_active',
            'expires_at',
            'created_at',
        ]

    def validate_code(self, value):
        return value.strip().upper()


class FlashSaleSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source='category.name', read_only=True, default='All Categories')

    class Meta:
        model = FlashSale
        fields = [
            'id',
            'title',
            'category',
            'category_name',
            'discount_percent',
            'starts_at',
            'ends_at',
            'is_active',
            'created_at',
        ]


class StoreSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = StoreSettings
        fields = '__all__'


class StaffPermissionSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    is_active = serializers.BooleanField(source='user.is_active', read_only=True)

    class Meta:
        model = StaffPermission
        fields = [
            'id',
            'user',
            'username',
            'email',
            'is_active',
            'role_label',
            'can_manage_products',
            'can_manage_orders',
            'can_manage_customers',
            'can_manage_marketing',
            'can_view_analytics',
            'can_manage_settings',
            'updated_at',
        ]
        read_only_fields = ['user']


def _user_auth_metadata(user, profile):
    return {
        'is_staff': user.is_staff,
        'is_superuser': user.is_superuser,
        'is_seller': bool(profile.get('is_seller', False)),
        'email_verified': bool(profile.get('email_verified', False)),
        'email': user.email,
        'permissions': get_staff_permissions_dict(user),
    }


def build_auth_response_for_user(user):
    """Issue JWT access/refresh pair and role metadata for auto-login after verification/reset."""
    profile = UserProfile.objects.filter(user=user).values(
        'is_seller', 'email_verified', 'is_blocked'
    ).first() or {}
    if profile.get('is_blocked', False):
        raise AuthenticationFailed('Your account has been suspended. Please contact support.')

    refresh = RefreshToken.for_user(user)
    return {
        'refresh': str(refresh),
        'access': str(refresh.access_token),
        **_user_auth_metadata(user, profile),
    }


class MyTokenObtainPairSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        identifier = (attrs.get(self.username_field) or '').strip()
        if identifier:
            matched = User.objects.filter(username__iexact=identifier).first()
            if matched is None and '@' in identifier:
                matched = User.objects.filter(email__iexact=identifier).first()
            if matched is not None:
                attrs = {**attrs, self.username_field: matched.username}

        data = super().validate(attrs)
        profile = UserProfile.objects.filter(user=self.user).values(
            'is_seller', 'email_verified', 'is_blocked'
        ).first() or {}

        if profile.get('is_blocked', False):
            raise AuthenticationFailed('Your account has been suspended. Please contact support.')

        if (
            getattr(settings, 'REQUIRE_EMAIL_VERIFICATION', False)
            and getattr(settings, 'EMAIL_HOST', '')
            and not profile.get('email_verified', False)
        ):
            raise AuthenticationFailed('Please verify your email address before signing in.')

        data.update(_user_auth_metadata(self.user, profile))
        return data


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, value):
        return value.strip().lower()


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)
    confirm_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, data):
        if data.get('new_password') != data.get('confirm_password'):
            raise serializers.ValidationError({'confirm_password': 'Passwords do not match.'})

        user = decode_uid_to_user(data.get('uid'))
        if user is None or not user.is_active or not default_token_generator.check_token(user, data.get('token', '')):
            raise serializers.ValidationError({'token': 'This password reset link is invalid or has expired.'})

        try:
            validate_password(data['new_password'], user=user)
        except DjangoValidationError as error:
            raise serializers.ValidationError({'new_password': error.messages}) from error

        data['user'] = user
        return data


class EmailVerificationConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()

    def validate(self, data):
        user = decode_uid_to_user(data.get('uid'))
        if user is None or not email_verification_token.check_token(user, data.get('token', '')):
            raise serializers.ValidationError({'token': 'This verification link is invalid or has expired.'})
        data['user'] = user
        return data


class EmailOTPConfirmSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.RegexField(
        regex=r'^\d{6}$',
        error_messages={'invalid': 'Enter a valid 6-digit numeric OTP code.'},
    )

    def validate_email(self, value):
        return value.strip().lower()

    def validate(self, data):
        user = User.objects.select_related('userprofile').filter(email__iexact=data['email']).first()
        if user is None:
            raise serializers.ValidationError({'email': 'No account found with this email address.'})

        ok, err_msg = verify_email_otp_code(user, data['otp'])
        if not ok:
            raise serializers.ValidationError({'otp': err_msg})

        data['user'] = user
        return data


class EmailOTPResendSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, value):
        return value.strip().lower()
