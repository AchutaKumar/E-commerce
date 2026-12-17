from django.contrib import admin
from .models import (
    Category,
    Coupon,
    FlashSale,
    Order,
    OrderItem,
    OrderNotification,
    OrderStatusHistory,
    Product,
    ProductReview,
    ProductVariation,
    DeliveryAddress,
    ReturnRequest,
    SellerNotification,
    StaffPermission,
    StoreSettings,
    SupportInquiry,
    UserProfile,
)


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = ('product', 'quantity', 'price')


class OrderStatusHistoryInline(admin.TabularInline):
    model = OrderStatusHistory
    extra = 0
    readonly_fields = ('created_at',)


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ('id', 'tracking_number', 'user', 'status', 'total_amount', 'payment_method', 'created_at')
    list_filter = ('status', 'payment_method', 'created_at')
    search_fields = ('id', 'tracking_number', 'shipping_name', 'user__username')
    readonly_fields = ('created_at', 'updated_at')
    inlines = [OrderItemInline, OrderStatusHistoryInline]


@admin.register(OrderNotification)
class OrderNotificationAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'order', 'status', 'title', 'is_read', 'created_at')
    list_filter = ('status', 'is_read')
    search_fields = ('title', 'message', 'user__username', 'order__tracking_number')


admin.site.register(Category)
admin.site.register(Product)
admin.site.register(ProductVariation)
admin.site.register(ReturnRequest)
admin.site.register(ProductReview)
admin.site.register(SupportInquiry)
admin.site.register(Coupon)
admin.site.register(FlashSale)
admin.site.register(StoreSettings)
admin.site.register(StaffPermission)
admin.site.register(UserProfile)
admin.site.register(OrderItem)
admin.site.register(OrderStatusHistory)
admin.site.register(SellerNotification)
admin.site.register(DeliveryAddress)
