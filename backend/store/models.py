import uuid
from django.db import models
from django.contrib.auth.models import User


class Category(models.Model):
    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(max_length=100, unique=True)
    parent = models.ForeignKey(
        'self',
        related_name='subcategories',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    collection_tag = models.CharField(max_length=80, blank=True, default='', db_default='')

    def __str__(self):
        return self.name


class Product(models.Model):
    category = models.ForeignKey(Category, related_name='product', on_delete=models.PROTECT)
    seller = models.ForeignKey(
        User,
        related_name='products',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    stock = models.PositiveIntegerField(default=10, db_default=10)
    low_stock_threshold = models.PositiveIntegerField(default=5, db_default=5)
    hide_when_out_of_stock = models.BooleanField(default=False, db_default=False)
    image = models.ImageField(upload_to='product/', blank=True, null=True)
    video_url = models.URLField(blank=True, default='', db_default='')
    tags = models.CharField(max_length=255, blank=True, default='', db_default='')
    views_count = models.PositiveIntegerField(default=0, db_default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class ProductVariation(models.Model):
    product = models.ForeignKey(Product, related_name='variations', on_delete=models.CASCADE)
    sku = models.CharField(max_length=64, blank=True, default='')
    size = models.CharField(max_length=40, blank=True, default='')
    color = models.CharField(max_length=40, blank=True, default='')
    material = models.CharField(max_length=60, blank=True, default='')
    price_adjustment = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    stock = models.PositiveIntegerField(default=10)

    def __str__(self):
        parts = [p for p in (self.size, self.color, self.material) if p]
        return f"{self.product.name} ({' / '.join(parts) or self.sku or 'Variant'})"


class UserProfile(models.Model):
    TIER_STANDARD = 'standard'
    TIER_VIP = 'vip'
    TIER_CHOICES = [
        (TIER_STANDARD, 'Standard Buyer'),
        (TIER_VIP, 'VIP Customer'),
    ]

    user = models.OneToOneField(User, on_delete=models.CASCADE)
    bio = models.TextField(blank=True)
    avatar = models.URLField(blank=True)
    phone_number = models.CharField(max_length=20, blank=True)
    is_seller = models.BooleanField(default=False, db_default=False)
    store_name = models.CharField(max_length=120, blank=True, default='', db_default='')
    email_verified = models.BooleanField(default=False, db_default=False)
    email_otp_hash = models.CharField(max_length=128, blank=True, default='', db_default='')
    email_otp_expires_at = models.DateTimeField(null=True, blank=True)
    email_otp_attempts = models.PositiveSmallIntegerField(default=0, db_default=0)
    customer_tier = models.CharField(
        max_length=20,
        choices=TIER_CHOICES,
        default=TIER_STANDARD,
        db_default=TIER_STANDARD,
    )
    is_blocked = models.BooleanField(default=False, db_default=False)

    def __str__(self):
        return self.user.username


def generate_tracking_number():
    return f"LK-{uuid.uuid4().hex[:10].upper()}"


class Order(models.Model):
    STATUS_PENDING = 'pending'
    STATUS_PROCESSING = 'processing'
    STATUS_SHIPPED = 'shipped'
    STATUS_OUT_FOR_DELIVERY = 'out_for_delivery'
    STATUS_DELIVERED = 'delivered'
    STATUS_CANCELLED = 'cancelled'

    STATUS_CHOICES = [
        (STATUS_PENDING, 'Order Placed'),
        (STATUS_PROCESSING, 'Processing'),
        (STATUS_SHIPPED, 'Shipped'),
        (STATUS_OUT_FOR_DELIVERY, 'Out for Delivery'),
        (STATUS_DELIVERED, 'Delivered'),
        (STATUS_CANCELLED, 'Cancelled'),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True, null=True, blank=True)
    total_amount = models.DecimalField(max_digits=10, decimal_places=2)
    shipping_name = models.CharField(max_length=150, blank=True, default='')
    shipping_address = models.TextField(blank=True, default='')
    phone_number = models.CharField(max_length=20, blank=True, default='')
    payment_method = models.CharField(max_length=20, default='COD')
    status = models.CharField(
        max_length=32,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
        db_default=STATUS_PENDING,
    )
    tracking_number = models.CharField(max_length=32, unique=True, null=True, blank=True)
    carrier = models.CharField(
        max_length=80,
        blank=True,
        default='LoyalKart Express',
        db_default='LoyalKart Express',
    )
    estimated_delivery = models.DateField(null=True, blank=True)
    coupon_code = models.CharField(max_length=40, blank=True, default='', db_default='')
    discount_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0, db_default=0)
    shipping_fee = models.DecimalField(max_digits=10, decimal_places=2, default=0, db_default=0)
    tax_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0, db_default=0)

    def save(self, *args, **kwargs):
        if not self.tracking_number:
            self.tracking_number = generate_tracking_number()
        super().save(*args, **kwargs)

    def __str__(self):
        return f'Order #{self.id} ({self.get_status_display()})'


class OrderStatusHistory(models.Model):
    order = models.ForeignKey(Order, related_name='status_history', on_delete=models.CASCADE)
    status = models.CharField(max_length=32, choices=Order.STATUS_CHOICES)
    note = models.CharField(max_length=255, blank=True, default='')
    location = models.CharField(max_length=120, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']

    def __str__(self):
        return f'Order #{self.order_id}: {self.get_status_display()}'


class OrderNotification(models.Model):
    user = models.ForeignKey(User, related_name='order_notifications', on_delete=models.CASCADE)
    order = models.ForeignKey(Order, related_name='notifications', on_delete=models.CASCADE)
    status = models.CharField(max_length=32, choices=Order.STATUS_CHOICES)
    title = models.CharField(max_length=150)
    message = models.TextField()
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return f'Notification for {self.user.username}: {self.title}'


class OrderItem(models.Model):
    order = models.ForeignKey(Order, related_name='item', on_delete=models.CASCADE)
    product = models.ForeignKey(Product, on_delete=models.PROTECT, null=True, blank=True)
    product_name = models.CharField(max_length=200, blank=True, default='', db_default='')
    quantity = models.PositiveIntegerField(default=1)
    price = models.DecimalField(max_digits=10, decimal_places=2)

    def __str__(self):
        label = self.product.name if self.product_id else (self.product_name or 'Deleted Product')
        return f'{self.quantity} x {label}'


class SellerNotification(models.Model):
    seller = models.ForeignKey(User, related_name='seller_notifications', on_delete=models.CASCADE)
    product_name = models.CharField(max_length=200)
    reason = models.TextField()
    deleted_by = models.CharField(max_length=150, blank=True, default='')
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return f'Seller notice for {self.seller.username}: {self.product_name}'


class Cart(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'Cart {self.id} for {self.user}'

    @property
    def total(self):
        return sum(item.subtotal for item in self.item.all())


class CartItem(models.Model):
    cart = models.ForeignKey(Cart, related_name='item', on_delete=models.CASCADE)
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    quantity = models.PositiveIntegerField(default=1)

    def __str__(self):
        return f'{self.quantity} x {self.product.name}'

    @property
    def subtotal(self):
        return self.quantity * self.product.price


class ReturnRequest(models.Model):
    STATUS_REQUESTED = 'requested'
    STATUS_APPROVED = 'approved'
    STATUS_REFUNDED = 'refunded'
    STATUS_REJECTED = 'rejected'
    STATUS_CHOICES = [
        (STATUS_REQUESTED, 'Requested'),
        (STATUS_APPROVED, 'Approved'),
        (STATUS_REFUNDED, 'Refunded'),
        (STATUS_REJECTED, 'Rejected'),
    ]

    order = models.ForeignKey(Order, related_name='return_requests', on_delete=models.CASCADE)
    reason = models.TextField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_REQUESTED)
    refund_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    restocked = models.BooleanField(default=False)
    admin_note = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class ProductReview(models.Model):
    product = models.ForeignKey(Product, related_name='reviews', on_delete=models.CASCADE)
    user = models.ForeignKey(User, related_name='reviews', on_delete=models.CASCADE)
    rating = models.PositiveSmallIntegerField(default=5)
    comment = models.TextField()
    is_approved = models.BooleanField(default=True)
    admin_reply = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']


class SupportInquiry(models.Model):
    STATUS_OPEN = 'open'
    STATUS_IN_PROGRESS = 'in_progress'
    STATUS_RESOLVED = 'resolved'
    STATUS_CHOICES = [
        (STATUS_OPEN, 'Open'),
        (STATUS_IN_PROGRESS, 'In Progress'),
        (STATUS_RESOLVED, 'Resolved'),
    ]

    user = models.ForeignKey(User, related_name='support_inquiries', on_delete=models.SET_NULL, null=True, blank=True)
    name = models.CharField(max_length=120)
    email = models.EmailField()
    subject = models.CharField(max_length=180)
    message = models.TextField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_OPEN)
    admin_reply = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']


class Coupon(models.Model):
    TYPE_PERCENT = 'percent'
    TYPE_FIXED = 'fixed'
    TYPE_BOGO = 'bogo'
    TYPE_FREE_SHIPPING = 'free_shipping'
    TYPE_CHOICES = [
        (TYPE_PERCENT, 'Percentage Discount'),
        (TYPE_FIXED, 'Fixed Amount Discount'),
        (TYPE_BOGO, 'Buy One Get One (BOGO)'),
        (TYPE_FREE_SHIPPING, 'Free Shipping'),
    ]

    code = models.CharField(max_length=40, unique=True)
    discount_type = models.CharField(max_length=20, choices=TYPE_CHOICES, default=TYPE_PERCENT)
    discount_value = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    min_order_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    is_active = models.BooleanField(default=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class FlashSale(models.Model):
    title = models.CharField(max_length=120)
    category = models.ForeignKey(Category, null=True, blank=True, on_delete=models.SET_NULL)
    discount_percent = models.PositiveSmallIntegerField(default=10)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)


class StoreSettings(models.Model):
    announcement_text = models.CharField(
        max_length=220,
        default='Complimentary standard shipping on orders over $50 · 30-day easy returns',
    )
    hero_kicker = models.CharField(max_length=80, default='NEW SEASON · LOYALKART')
    hero_title = models.CharField(max_length=160, default='Modern essentials built for everyday pace.')
    hero_subtitle = models.TextField(
        default='Discover thoughtfully designed pieces curated across apparel, electronics, and lifestyle.',
    )
    hero_cta_text = models.CharField(max_length=60, default='Shop Collection')
    promo_popup_enabled = models.BooleanField(default=False)
    promo_popup_text = models.TextField(blank=True, default='')
    about_text = models.TextField(
        default='Founded with a focus on lasting quality, LoyalKart brings curated essentials directly to customers worldwide.',
    )
    return_policy_text = models.TextField(
        default='All unused items in original packaging are eligible for a 30-day hassle-free return or exchange.',
    )
    shipping_policy_text = models.TextField(
        default='Orders process in 1–2 business days with tracked courier delivery.',
    )
    payment_cod_enabled = models.BooleanField(default=True)
    payment_card_enabled = models.BooleanField(default=True)
    payment_upi_enabled = models.BooleanField(default=True)
    payment_wallet_enabled = models.BooleanField(default=True)
    free_shipping_threshold = models.DecimalField(max_digits=10, decimal_places=2, default=50)
    flat_shipping_rate = models.DecimalField(max_digits=10, decimal_places=2, default=7.99)
    weight_rate_per_kg = models.DecimalField(max_digits=10, decimal_places=2, default=2.50)
    regional_shipping_notes = models.TextField(
        blank=True,
        default='Standard rates apply nationwide; remote zones may incur +$5 surcharge.',
    )
    tax_rate_percent = models.DecimalField(max_digits=5, decimal_places=2, default=18.00)
    auto_hide_out_of_stock = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


class StaffPermission(models.Model):
    user = models.OneToOneField(User, related_name='staff_permission', on_delete=models.CASCADE)
    role_label = models.CharField(max_length=80, default='Store Manager')
    can_manage_products = models.BooleanField(default=True)
    can_manage_orders = models.BooleanField(default=True)
    can_manage_customers = models.BooleanField(default=True)
    can_manage_marketing = models.BooleanField(default=True)
    can_view_analytics = models.BooleanField(default=True)
    can_manage_settings = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.user.username} - {self.role_label}"


class DeliveryAddress(models.Model):
    ADDRESS_TYPE_CHOICES = [
        ('home', 'Home'),
        ('work', 'Work'),
        ('other', 'Other'),
    ]

    user = models.ForeignKey(User, related_name='delivery_addresses', on_delete=models.CASCADE)
    # Personal Information
    full_name = models.CharField(max_length=150)
    mobile_number = models.CharField(max_length=20)
    alternate_mobile_number = models.CharField(max_length=20, blank=True, default='')
    # Address Information
    house_flat_building = models.CharField(max_length=180)
    apartment_society = models.CharField(max_length=180)
    street_road = models.CharField(max_length=180)
    area_locality = models.CharField(max_length=180)
    landmark = models.CharField(max_length=180, blank=True, default='')
    # Location Information
    country = models.CharField(max_length=100, default='India')
    state = models.CharField(max_length=100)
    city = models.CharField(max_length=100)
    district = models.CharField(max_length=100)
    pin_code = models.CharField(max_length=20)
    # Preferences
    address_type = models.CharField(max_length=16, choices=ADDRESS_TYPE_CHOICES, default='home')
    is_default = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-is_default', '-updated_at', '-id']

    def format_full_address(self):
        line_parts = [
            self.house_flat_building,
            self.apartment_society,
            self.street_road,
            self.area_locality,
        ]
        if self.landmark:
            line_parts.append(f"Near {self.landmark}")
        location_parts = [
            self.city,
            self.district if self.district and self.district.lower() != (self.city or '').lower() else '',
            f"{self.state} - {self.pin_code}" if self.pin_code else self.state,
            self.country,
        ]
        parts = [p.strip() for p in [*line_parts, *location_parts] if p and p.strip()]
        return ', '.join(parts)[:1000]

    def __str__(self):
        return f"{self.full_name} ({self.get_address_type_display()}) - {self.pin_code}"
