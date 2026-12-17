from django.urls import path
from . import views
from rest_framework_simplejwt.views import (
    TokenRefreshView,
)

urlpatterns = [
    path('register/', views.register_view, name='register'),
    path('verify-email/confirm/', views.verify_email_confirm, name='verify_email_confirm'),
    path('verify-email/resend/', views.resend_verification_email, name='resend_verification_email'),
    path('password-reset/', views.password_reset_request, name='password_reset_request'),
    path('password-reset/confirm/', views.password_reset_confirm, name='password_reset_confirm'),
    path('login/', views.MyTokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('products/', views.get_products),
    path('products/create/', views.create_product),
    path('products/<int:pk>/', views.get_product),
    path('category/', views.get_category),
    path('cart/', views.get_cart),
    path('cart/add/', views.add_to_cart),
    path('cart/remove/', views.remove_from_cart),
    path('cart/update/', views.update_cart_quantity),
    path('orders/', views.get_orders),
    path('orders/create/', views.create_order),
    path('orders/track/', views.track_order),
    path('orders/<int:pk>/', views.get_order_detail),
    path('orders/<int:pk>/status/', views.update_order_status_view),
    path('notifications/', views.get_notifications),
    path('notifications/read/', views.mark_notifications_read),
    path('seller/products/', views.seller_products),
    path('seller/products/<int:pk>/', views.seller_product_detail),
    path('seller/orders/', views.seller_orders),
    path('seller/orders/<int:pk>/status/', views.seller_update_order_status),
    path('profile/', views.get_profile),
]
