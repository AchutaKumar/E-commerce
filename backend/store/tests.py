from decimal import Decimal
from io import BytesIO
import re
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core import mail
from django.db import DatabaseError
from django.db.models.deletion import ProtectedError
from django.test import TestCase, override_settings
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from .models import (
	Cart,
	CartItem,
	Category,
	Order,
	OrderItem,
	OrderNotification,
	OrderStatusHistory,
	Product,
	UserProfile,
)


class StoreAPITests(TestCase):
	def setUp(self):
		self.user = User.objects.create_user(
			username='shopper',
			email='shopper@example.com',
			password='AComplex-password-9182!',
		)
		self.category = Category.objects.create(name='Electronics', slug='electronics')
		self.product = Product.objects.create(
			category=self.category,
			name='Studio Headphones',
			price=Decimal('19.99'),
		)
		self.client = APIClient()
		self.client.force_authenticate(user=self.user)

	def checkout_payload(self, **overrides):
		return {
			'name': 'Shopper Name',
			'address': '42 Market Street',
			'phone': '+1 (555) 123-4567',
			'payment_method': 'COD',
			**overrides,
		}

	def test_add_to_cart_rejects_non_positive_quantity(self):
		response = self.client.post(
			'/api/cart/add/',
			{'product_id': self.product.pk, 'quantity': 0},
			format='json',
		)

		self.assertEqual(response.status_code, 400)
		self.assertFalse(Cart.objects.filter(user=self.user).exists())

	def test_cart_add_update_and_remove_preserve_response_contract(self):
		added = self.client.post(
			'/api/cart/add/',
			{'product_id': self.product.pk, 'quantity': 2},
			format='json',
		)
		self.assertEqual(added.status_code, 200)
		self.assertEqual(added.data['item'][0]['product_name'], 'Studio Headphones')
		self.assertEqual(Decimal(added.data['total']), Decimal('39.98'))

		item_id = added.data['item'][0]['id']
		updated = self.client.post(
			'/api/cart/update/',
			{'item_id': item_id, 'quantity': 3},
			format='json',
		)
		self.assertEqual(updated.status_code, 200)
		self.assertEqual(updated.data['item'][0]['quantity'], 3)

		removed = self.client.post(
			'/api/cart/remove/',
			{'item_id': item_id},
			format='json',
		)
		self.assertEqual(removed.status_code, 200)
		self.assertEqual(removed.data['item'], [])

	def test_jwt_login_and_unauthenticated_cart_access(self):
		anonymous_client = APIClient()
		denied = anonymous_client.get('/api/cart/')
		self.assertEqual(denied.status_code, 401)

		login = anonymous_client.post(
			'/api/login/',
			{'username': 'shopper', 'password': 'AComplex-password-9182!'},
			format='json',
		)
		self.assertEqual(login.status_code, 200)
		self.assertIn('access', login.data)
		self.assertIn('refresh', login.data)
		self.assertFalse(login.data['is_staff'])

	def test_cart_mutations_reject_other_users_items(self):
		other_user = User.objects.create_user(username='other-shopper', password='password')
		other_cart = Cart.objects.create(user=other_user)
		other_item = CartItem.objects.create(cart=other_cart, product=self.product, quantity=1)

		update_response = self.client.post(
			'/api/cart/update/',
			{'item_id': other_item.pk, 'quantity': 4},
			format='json',
		)
		remove_response = self.client.post(
			'/api/cart/remove/',
			{'item_id': other_item.pk},
			format='json',
		)

		self.assertEqual(update_response.status_code, 404)
		self.assertEqual(remove_response.status_code, 404)
		other_item.refresh_from_db()
		self.assertEqual(other_item.quantity, 1)

	def test_checkout_persists_frontend_fields_and_clears_cart(self):
		cart = Cart.objects.create(user=self.user)
		CartItem.objects.create(cart=cart, product=self.product, quantity=2)

		response = self.client.post(
			'/api/orders/create/',
			self.checkout_payload(),
			format='json',
		)

		self.assertEqual(response.status_code, 201)
		order = Order.objects.get(pk=response.data['order_id'])
		self.assertEqual(order.total_amount, Decimal('39.98'))
		self.assertEqual(order.shipping_name, 'Shopper Name')
		self.assertEqual(order.shipping_address, '42 Market Street')
		self.assertEqual(order.phone_number, '+1 (555) 123-4567')
		self.assertEqual(order.payment_method, 'COD')
		self.assertEqual(OrderItem.objects.filter(order=order).count(), 1)
		self.assertFalse(cart.item.exists())

	def test_checkout_preserves_existing_online_payment_choice(self):
		cart = Cart.objects.create(user=self.user)
		CartItem.objects.create(cart=cart, product=self.product, quantity=1)

		response = self.client.post(
			'/api/orders/create/',
			self.checkout_payload(payment_method='credit'),
			format='json',
		)

		self.assertEqual(response.status_code, 201)
		order = Order.objects.get(pk=response.data['order_id'])
		self.assertEqual(order.payment_method, 'credit')
		self.assertFalse(cart.item.exists())

	def test_checkout_rolls_back_if_order_items_fail(self):
		cart = Cart.objects.create(user=self.user)
		CartItem.objects.create(cart=cart, product=self.product, quantity=1)

		with self.assertLogs('store.views', level='ERROR'):
			with patch('store.views.OrderItem.objects.bulk_create', side_effect=DatabaseError):
				response = self.client.post(
					'/api/orders/create/',
					self.checkout_payload(),
					format='json',
				)

		self.assertEqual(response.status_code, 500)
		self.assertFalse(Order.objects.exists())
		self.assertTrue(cart.item.exists())

	def test_profile_creates_missing_profile_and_ignores_staff_updates(self):
		response = self.client.get('/api/profile/')

		self.assertEqual(response.status_code, 200)
		self.assertTrue(UserProfile.objects.filter(user=self.user).exists())

		update_response = self.client.put(
			'/api/profile/',
			{
				'username': 'shopper-updated',
				'email': 'updated@example.com',
				'phone_number': '5551234567',
				'is_staff': True,
			},
			format='json',
		)

		self.assertEqual(update_response.status_code, 200)
		self.user.refresh_from_db()
		self.assertFalse(self.user.is_staff)
		self.assertEqual(self.user.username, 'shopper-updated')
		self.assertEqual(self.user.userprofile.phone_number, '5551234567')

	def test_registration_enforces_password_validators_and_creates_profile(self):
		weak_response = APIClient().post(
			'/api/register/',
			{
				'username': 'new-shopper',
				'email': 'new@example.com',
				'password': 'password',
				'password2': 'password',
			},
			format='json',
		)
		self.assertEqual(weak_response.status_code, 400)

		response = APIClient().post(
			'/api/register/',
			{
				'username': 'new-shopper',
				'email': 'new@example.com',
				'password': 'ASeparate-complex-4821!',
				'password2': 'ASeparate-complex-4821!',
				'phone_number': '5557654321',
			},
			format='json',
		)

		self.assertEqual(response.status_code, 201)
		registered_user = User.objects.get(username='new-shopper')
		self.assertTrue(registered_user.check_password('ASeparate-complex-4821!'))
		self.assertEqual(registered_user.userprofile.phone_number, '5557654321')

	def test_admin_product_endpoint_validates_and_requires_staff(self):
		payload = {'name': 'New item', 'price': '0', 'category': self.category.pk}
		denied = self.client.post('/api/products/create/', payload, format='json')
		self.assertEqual(denied.status_code, 403)

		admin = User.objects.create_user(username='catalog-admin', password='password', is_staff=True)
		self.client.force_authenticate(user=admin)
		invalid = self.client.post('/api/products/create/', payload, format='json')
		self.assertEqual(invalid.status_code, 400)
		self.assertEqual(Product.objects.count(), 1)

		image_file = BytesIO()
		Image.new('RGB', (2, 2), color='green').save(image_file, format='PNG')
		valid_image = SimpleUploadedFile(
			'new-item.png',
			image_file.getvalue(),
			content_type='image/png',
		)
		invalid_payload = {
			'name': 'Invalid image',
			'price': '25.50',
			'category': self.category.pk,
			'image': SimpleUploadedFile('invalid.png', b'not an image', content_type='image/png'),
		}
		invalid_image = self.client.post(
			'/api/products/create/',
			invalid_payload,
			format='multipart',
		)
		self.assertEqual(invalid_image.status_code, 400)

		admin_payload = {
			'name': 'New item',
			'price': '25.50',
			'category': self.category.pk,
			'image': valid_image,
		}
		with TemporaryDirectory() as media_root, override_settings(
			MEDIA_ROOT=media_root,
			CLOUDINARY_URL='cloudinary://test:test@cloud',
		):
			created = self.client.post(
				'/api/products/create/',
				admin_payload,
				format='multipart',
			)

		self.assertEqual(created.status_code, 201)
		created_product = Product.objects.get(name='New item')
		self.assertEqual(created_product.price, Decimal('25.50'))
		self.assertTrue(created_product.image.name)

	def test_admin_product_image_requires_persistent_storage(self):
		admin = User.objects.create_user(username='image-admin', password='password', is_staff=True)
		self.client.force_authenticate(user=admin)

		image_file = BytesIO()
		Image.new('RGB', (2, 2), color='green').save(image_file, format='PNG')
		payload = {
			'name': 'Image storage check',
			'price': '12.50',
			'category': self.category.pk,
			'image': SimpleUploadedFile(
				'storage-check.png',
				image_file.getvalue(),
				content_type='image/png',
			),
		}

		with override_settings(CLOUDINARY_URL=''):
			response = self.client.post(
				'/api/products/create/',
				payload,
				format='multipart',
			)

		self.assertEqual(response.status_code, 503)
		self.assertIn('CLOUDINARY_URL', response.data['error'])
		self.assertFalse(Product.objects.filter(name='Image storage check').exists())

		payload.pop('image')
		payload['name'] = 'No-image product'
		no_image_response = self.client.post(
			'/api/products/create/',
			payload,
			format='multipart',
		)

		self.assertEqual(no_image_response.status_code, 201)
		self.assertFalse(Product.objects.get(name='No-image product').image)

	def test_product_filters_remain_paginated(self):
		for index in range(13):
			Product.objects.create(
				category=self.category,
				name=f'Headphones {index}',
				price=Decimal('10.00'),
			)

		response = APIClient().get(
			f'/api/products/?q=headphones&category={self.category.pk}'
		)

		self.assertEqual(response.status_code, 200)
		self.assertEqual(len(response.data['results']), 12)
		self.assertIsNotNone(response.data['next'])

	def test_category_endpoint_returns_categories(self):
		response = APIClient().get('/api/category/')

		self.assertEqual(response.status_code, 200)
		self.assertEqual(response.data, [{'id': self.category.pk, 'name': 'Electronics', 'slug': 'electronics'}])

	def test_referenced_catalog_data_cannot_be_cascade_deleted(self):
		order = Order.objects.create(user=self.user, total_amount=Decimal('19.99'))
		OrderItem.objects.create(order=order, product=self.product, quantity=1, price=self.product.price)

		with self.assertRaises(ProtectedError):
			self.product.delete()
		with self.assertRaises(ProtectedError):
			self.category.delete()

	def test_order_creation_generates_tracking_and_notification(self):
		cart = Cart.objects.create(user=self.user)
		CartItem.objects.create(cart=cart, product=self.product, quantity=1)

		response = self.client.post(
			'/api/orders/create/',
			self.checkout_payload(),
			format='json',
		)
		self.assertEqual(response.status_code, 201)
		self.assertTrue(response.data['tracking_number'].startswith('LK-'))
		self.assertEqual(response.data['status'], Order.STATUS_PENDING)

		order = Order.objects.get(pk=response.data['order_id'])
		self.assertEqual(order.status_history.count(), 1)
		self.assertEqual(OrderNotification.objects.filter(user=self.user, order=order).count(), 1)

		list_res = self.client.get('/api/orders/')
		self.assertEqual(list_res.status_code, 200)
		self.assertEqual(len(list_res.data), 1)
		self.assertEqual(list_res.data[0]['tracking_number'], order.tracking_number)

		track_res = self.client.get(f'/api/orders/track/?q={order.tracking_number}')
		self.assertEqual(track_res.status_code, 200)
		self.assertEqual(track_res.data['id'], order.pk)

	def test_order_tracking_is_scoped_to_owner(self):
		other_user = User.objects.create_user(username='other-buyer', password='password')
		other_order = Order.objects.create(user=other_user, total_amount=Decimal('19.99'))

		detail_res = self.client.get(f'/api/orders/{other_order.pk}/')
		track_res = self.client.get(f'/api/orders/track/?q={other_order.tracking_number}')

		self.assertEqual(detail_res.status_code, 404)
		self.assertEqual(track_res.status_code, 404)

	def test_admin_order_status_update_creates_history_and_unread_notification(self):
		order = Order.objects.create(user=self.user, total_amount=Decimal('19.99'))

		denied = self.client.post(
			f'/api/orders/{order.pk}/status/',
			{'status': Order.STATUS_SHIPPED},
			format='json',
		)
		self.assertEqual(denied.status_code, 403)

		admin = User.objects.create_user(username='ops-admin', password='password', is_staff=True)
		self.client.force_authenticate(user=admin)
		updated = self.client.post(
			f'/api/orders/{order.pk}/status/',
			{
				'status': Order.STATUS_SHIPPED,
				'note': 'Departed regional sorting center',
				'location': 'Newark, NJ',
				'carrier': 'LoyalKart Air',
			},
			format='json',
		)
		self.assertEqual(updated.status_code, 200)
		self.assertEqual(updated.data['status'], Order.STATUS_SHIPPED)
		self.assertEqual(updated.data['carrier'], 'LoyalKart Air')
		self.assertEqual(len(updated.data['status_history']), 2)

		self.client.force_authenticate(user=self.user)
		notif_res = self.client.get('/api/notifications/')
		self.assertEqual(notif_res.status_code, 200)
		self.assertEqual(notif_res.data['unread_count'], 2)
		self.assertEqual(notif_res.data['notifications'][0]['status'], Order.STATUS_SHIPPED)
		self.assertIn('Newark, NJ', notif_res.data['notifications'][0]['message'])

		read_one = self.client.post(
			'/api/notifications/read/',
			{'notification_id': notif_res.data['notifications'][0]['id']},
			format='json',
		)
		self.assertEqual(read_one.status_code, 200)
		self.assertEqual(read_one.data['unread_count'], 1)

		read_all = self.client.post('/api/notifications/read/', {}, format='json')
		self.assertEqual(read_all.status_code, 200)
		self.assertEqual(read_all.data['unread_count'], 0)

	def test_direct_order_status_save_signal_notifies_customer(self):
		order = Order.objects.create(user=self.user, total_amount=Decimal('19.99'))
		order.status = Order.STATUS_DELIVERED
		order.save()

		self.assertEqual(
			OrderStatusHistory.objects.filter(order=order, status=Order.STATUS_DELIVERED).count(),
			1,
		)
		self.assertEqual(
			OrderNotification.objects.filter(user=self.user, order=order, status=Order.STATUS_DELIVERED).count(),
			1,
		)

	def test_seller_can_upload_and_update_own_product(self):
		seller = User.objects.create_user(username='craft-seller', password='password')
		self.client.force_authenticate(user=seller)

		created = self.client.post(
			'/api/seller/products/',
			{
				'name': 'Handmade Ceramic Bowl',
				'description': 'Wheel-thrown stoneware.',
				'price': '38.00',
				'category': self.category.pk,
			},
		)
		self.assertEqual(created.status_code, 201)
		product_id = created.data['id']
		self.assertEqual(created.data['seller'], seller.pk)
		self.assertEqual(created.data['seller_username'], 'craft-seller')
		self.assertTrue(seller.userprofile.is_seller)

		updated = self.client.patch(
			f'/api/seller/products/{product_id}/',
			{'name': 'Handmade Ceramic Bowl (Large)', 'price': '42.50'},
			format='json',
		)
		self.assertEqual(updated.status_code, 200)
		self.assertEqual(updated.data['name'], 'Handmade Ceramic Bowl (Large)')
		self.assertEqual(updated.data['price'], '42.50')

		public_res = self.client.get(f'/api/products/{product_id}/')
		self.assertEqual(public_res.status_code, 200)
		self.assertEqual(public_res.data['name'], 'Handmade Ceramic Bowl (Large)')

	def test_seller_product_mutations_reject_other_users(self):
		seller = User.objects.create_user(username='owner-seller', password='password')
		product = Product.objects.create(
			category=self.category,
			seller=seller,
			name='Seller Exclusive',
			description='Owned by owner-seller',
			price=Decimal('50.00'),
		)

		self.client.force_authenticate(user=self.user)
		patch_res = self.client.patch(
			f'/api/seller/products/{product.pk}/',
			{'price': '1.00'},
			format='json',
		)
		del_res = self.client.delete(f'/api/seller/products/{product.pk}/')
		self.assertEqual(patch_res.status_code, 404)
		self.assertEqual(del_res.status_code, 404)

	def test_seller_views_and_updates_orders_and_notifies_buyer(self):
		seller = User.objects.create_user(username='gadget-seller', password='password')
		seller_product = Product.objects.create(
			category=self.category,
			seller=seller,
			name='Mechanical Macro Pad',
			description='Compact aluminum keypad',
			price=Decimal('65.00'),
		)

		# Buyer purchases from seller
		self.client.force_authenticate(user=self.user)
		self.client.post('/api/cart/add/', {'product_id': seller_product.pk, 'quantity': 2}, format='json')
		order_res = self.client.post(
			'/api/orders/create/',
			{
				'name': 'Jane Buyer',
				'address': '100 Main St',
				'phone': '5551234567',
				'payment_method': 'COD',
			},
			format='json',
		)
		self.assertEqual(order_res.status_code, 201)
		order_id = order_res.data['order_id']

		# Unrelated user cannot view or update seller's order
		stranger = User.objects.create_user(username='other-seller', password='password')
		self.client.force_authenticate(user=stranger)
		self.assertEqual(len(self.client.get('/api/seller/orders/').data), 0)
		self.assertEqual(
			self.client.post(
				f'/api/seller/orders/{order_id}/status/',
				{'status': Order.STATUS_SHIPPED},
				format='json',
			).status_code,
			404,
		)

		# Actual seller sees order and updates status -> buyer is notified
		self.client.force_authenticate(user=seller)
		seller_orders = self.client.get('/api/seller/orders/')
		self.assertEqual(seller_orders.status_code, 200)
		self.assertEqual(len(seller_orders.data), 1)
		self.assertEqual(seller_orders.data[0]['seller_subtotal'], '130.00')

		status_res = self.client.post(
			f'/api/seller/orders/{order_id}/status/',
			{
				'status': Order.STATUS_SHIPPED,
				'note': 'Dropped at courier hub',
				'location': 'Austin, TX',
			},
			format='json',
		)
		self.assertEqual(status_res.status_code, 200)
		self.assertEqual(status_res.data['status'], Order.STATUS_SHIPPED)

		self.client.force_authenticate(user=self.user)
		buyer_notifs = self.client.get('/api/notifications/')
		self.assertEqual(buyer_notifs.status_code, 200)
		self.assertEqual(buyer_notifs.data['notifications'][0]['status'], Order.STATUS_SHIPPED)
		self.assertIn('Austin, TX', buyer_notifs.data['notifications'][0]['message'])

		# Ordered product cannot be deleted cleanly
		self.client.force_authenticate(user=seller)
		del_ordered = self.client.delete(f'/api/seller/products/{seller_product.pk}/')
		self.assertEqual(del_ordered.status_code, 400)

	def test_seller_manages_stock_and_order_deducts_and_restores_on_cancel(self):
		seller = User.objects.create_user(username='stock-seller', password='password')
		self.client.force_authenticate(user=seller)

		created = self.client.post(
			'/api/seller/products/',
			{
				'name': 'Limited Brass Pen',
				'description': 'Solid brass rollerball.',
				'price': '40.00',
				'stock': 3,
				'category': self.category.pk,
			},
			format='json',
		)
		self.assertEqual(created.status_code, 201)
		self.assertEqual(created.data['stock'], 3)
		prod_id = created.data['id']

		# Seller updates stock directly to 4
		patched = self.client.patch(
			f'/api/seller/products/{prod_id}/',
			{'stock': 4},
			format='json',
		)
		self.assertEqual(patched.status_code, 200)
		self.assertEqual(patched.data['stock'], 4)

		# Buyer cannot add more than available stock
		self.client.force_authenticate(user=self.user)
		too_many = self.client.post(
			'/api/cart/add/',
			{'product_id': prod_id, 'quantity': 5},
			format='json',
		)
		self.assertEqual(too_many.status_code, 400)

		added = self.client.post(
			'/api/cart/add/',
			{'product_id': prod_id, 'quantity': 2},
			format='json',
		)
		self.assertEqual(added.status_code, 200)

		order_res = self.client.post(
			'/api/orders/create/',
			self.checkout_payload(),
			format='json',
		)
		self.assertEqual(order_res.status_code, 201)
		order_id = order_res.data['order_id']

		product = Product.objects.get(pk=prod_id)
		self.assertEqual(product.stock, 2)

		# Cancelling the order via admin restores deducted stock
		admin = User.objects.create_user(username='stock-admin', password='password', is_staff=True)
		self.client.force_authenticate(user=admin)
		cancel_res = self.client.post(
			f'/api/orders/{order_id}/status/',
			{'status': Order.STATUS_CANCELLED, 'note': 'Cancelled by customer request'},
			format='json',
		)
		self.assertEqual(cancel_res.status_code, 200)
		product.refresh_from_db()
		self.assertEqual(product.stock, 4)

	def test_seller_can_only_update_status_up_to_shipped(self):
		seller = User.objects.create_user(username='dispatch-seller', password='password')
		prod = Product.objects.create(
			category=self.category,
			seller=seller,
			name='Travel Packing Cubes',
			description='Set of 4 compression cubes.',
			price=Decimal('32.00'),
			stock=5,
		)

		self.client.force_authenticate(user=self.user)
		self.client.post('/api/cart/add/', {'product_id': prod.pk, 'quantity': 1}, format='json')
		order_res = self.client.post('/api/orders/create/', self.checkout_payload(), format='json')
		order_id = order_res.data['order_id']

		self.client.force_authenticate(user=seller)
		# Blocked past shipped even while order is still pending
		for blocked_status in (Order.STATUS_OUT_FOR_DELIVERY, Order.STATUS_DELIVERED, Order.STATUS_CANCELLED):
			res = self.client.post(
				f'/api/seller/orders/{order_id}/status/',
				{'status': blocked_status},
				format='json',
			)
			self.assertEqual(res.status_code, 400)

		# Allowed up to shipped
		for allowed_status in (Order.STATUS_PROCESSING, Order.STATUS_SHIPPED):
			res = self.client.post(
				f'/api/seller/orders/{order_id}/status/',
				{'status': allowed_status},
				format='json',
			)
			self.assertEqual(res.status_code, 200)
			self.assertEqual(res.data['status'], allowed_status)

		# Once shipped, seller cannot update to ANY status
		for any_status in (
			Order.STATUS_PENDING,
			Order.STATUS_PROCESSING,
			Order.STATUS_SHIPPED,
			Order.STATUS_OUT_FOR_DELIVERY,
			Order.STATUS_DELIVERED,
			Order.STATUS_CANCELLED,
		):
			locked = self.client.post(
				f'/api/seller/orders/{order_id}/status/',
				{'status': any_status},
				format='json',
			)
			self.assertEqual(locked.status_code, 400)

	def test_seller_registration_and_login_return_is_seller_flag(self):
		reg = APIClient().post(
			'/api/register/',
			{
				'username': 'atelier-seller',
				'email': 'atelier@example.com',
				'password': 'ASeparate-complex-4821!',
				'password2': 'ASeparate-complex-4821!',
				'is_seller': True,
				'store_name': 'Atelier Studio',
			},
			format='json',
		)
		self.assertEqual(reg.status_code, 201)

		login = APIClient().post(
			'/api/login/',
			{'username': 'atelier-seller', 'password': 'ASeparate-complex-4821!'},
			format='json',
		)
		self.assertEqual(login.status_code, 200)
		self.assertTrue(login.data['is_seller'])
		self.assertFalse(login.data['is_staff'])

	def test_secure_registration_email_uniqueness_verification_and_email_login(self):
		# Rejects weak similarity password matching email/username
		similar = APIClient().post(
			'/api/register/',
			{
				'username': 'securebuyer',
				'email': 'SecureBuyer@Example.com',
				'password': 'SecureBuyer@Example.com',
				'password2': 'SecureBuyer@Example.com',
			},
			format='json',
		)
		self.assertEqual(similar.status_code, 400)

		# Valid registration normalizes email and sends verification email
		mail.outbox.clear()
		reg = APIClient().post(
			'/api/register/',
			{
				'username': 'securebuyer',
				'email': 'SecureBuyer@Example.com',
				'password': 'Vault-Key-9942!',
				'password2': 'Vault-Key-9942!',
				'phone_number': '5551234567',
			},
			format='json',
		)
		self.assertEqual(reg.status_code, 201)
		self.assertTrue(reg.data['email_verification_sent'])
		created_user = User.objects.get(username='securebuyer')
		self.assertEqual(created_user.email, 'securebuyer@example.com')

		# Duplicate case-insensitive email and username are rejected
		dup_email = APIClient().post(
			'/api/register/',
			{
				'username': 'othername',
				'email': 'SECUREBUYER@example.com',
				'password': 'Vault-Key-9942!',
				'password2': 'Vault-Key-9942!',
			},
			format='json',
		)
		self.assertEqual(dup_email.status_code, 400)

		# Login works via email address as well as username
		email_login = APIClient().post(
			'/api/login/',
			{'username': 'SECUREBUYER@example.com', 'password': 'Vault-Key-9942!'},
			format='json',
		)
		self.assertEqual(email_login.status_code, 200)
		self.assertFalse(email_login.data['email_verified'])

		# Verification link confirms email_verified=True
		self.assertEqual(len(mail.outbox), 1)
		match = re.search(r'/#/verify-email/([^/\s]+)/([^\s<"]+)', mail.outbox[0].body)
		self.assertIsNotNone(match)
		uid, token = match.groups()
		confirm = APIClient().post(
			'/api/verify-email/confirm/',
			{'uid': uid, 'token': token},
			format='json',
		)
		self.assertEqual(confirm.status_code, 200)
		self.assertIn('access', confirm.data)
		self.assertIn('refresh', confirm.data)
		self.assertTrue(confirm.data['email_verified'])
		created_user.userprofile.refresh_from_db()
		self.assertTrue(created_user.userprofile.email_verified)

		authed_profile = APIClient()
		authed_profile.credentials(HTTP_AUTHORIZATION=f"Bearer {confirm.data['access']}")
		self.assertEqual(authed_profile.get('/api/profile/').status_code, 200)

	def test_password_reset_request_and_confirm_flow_with_origin_guard(self):
		user = User.objects.create_user(
			username='reset-shopper',
			email='reset.shopper@example.com',
			password='Old-Password-7711!',
		)
		mail.outbox.clear()

		# Unknown email shows clear "No active account" 404 without sending email
		unknown = APIClient().post(
			'/api/password-reset/',
			{'email': 'nobody@example.com'},
			format='json',
		)
		self.assertEqual(unknown.status_code, 404)
		self.assertIn('No active account', unknown.data['error'])
		self.assertEqual(len(mail.outbox), 0)

		# Inactive account also returns 404 "No active account"
		User.objects.create_user(
			username='inactive-shopper',
			email='inactive@example.com',
			password='Old-Password-7711!',
			is_active=False,
		)
		inactive_res = APIClient().post(
			'/api/password-reset/',
			{'email': 'inactive@example.com'},
			format='json',
		)
		self.assertEqual(inactive_res.status_code, 404)
		self.assertIn('No active account', inactive_res.data['error'])
		self.assertEqual(len(mail.outbox), 0)

		# Untrusted Origin header cannot poison password reset URL
		res = APIClient().post(
			'/api/password-reset/',
			{'email': 'RESET.SHOPPER@example.com'},
			format='json',
			HTTP_ORIGIN='https://evil.attacker.example',
		)
		self.assertEqual(res.status_code, 200)
		self.assertEqual(len(mail.outbox), 1)
		body = mail.outbox[0].body
		self.assertIn('https://loyalkart.vercel.app/#/reset-password/', body)
		self.assertNotIn('evil.attacker.example', body)

		match = re.search(r'/#/reset-password/([^/\s]+)/([^\s<"]+)', body)
		self.assertIsNotNone(match)
		uid, token = match.groups()

		# Confirm updates password and invalidates reuse of token
		confirm = APIClient().post(
			'/api/password-reset/confirm/',
			{
				'uid': uid,
				'token': token,
				'new_password': 'Brand-New-Vault-8821!',
				'confirm_password': 'Brand-New-Vault-8821!',
			},
			format='json',
		)
		self.assertEqual(confirm.status_code, 200)
		self.assertIn('access', confirm.data)
		self.assertIn('refresh', confirm.data)

		authed_after_reset = APIClient()
		authed_after_reset.credentials(HTTP_AUTHORIZATION=f"Bearer {confirm.data['access']}")
		self.assertEqual(authed_after_reset.get('/api/profile/').status_code, 200)

		user.refresh_from_db()
		self.assertTrue(user.check_password('Brand-New-Vault-8821!'))

		# Reusing the same token must fail
		reuse = APIClient().post(
			'/api/password-reset/confirm/',
			{
				'uid': uid,
				'token': token,
				'new_password': 'Another-Vault-9921!',
				'confirm_password': 'Another-Vault-9921!',
			},
			format='json',
		)
		self.assertEqual(reuse.status_code, 400)

	def test_admin_panel_six_sections_and_staff_permissions(self):
		super_admin = User.objects.create_superuser(
			username='panel-super',
			email='panel.super@example.com',
			password='Admin-Vault-9991!',
		)
		self.client.force_authenticate(user=super_admin)

		# 1. Product & Inventory (categories, products, variations, auto-hide out-of-stock)
		cat_res = self.client.post(
			'/api/admin/catalog/categories/',
			{'name': 'Smart Home', 'parent': self.category.pk, 'collection_tag': 'Featured 2026'},
			format='json',
		)
		self.assertEqual(cat_res.status_code, 201)

		var_res = self.client.post(
			f'/api/admin/catalog/products/{self.product.pk}/variations/',
			{'sku': 'SKU-RED-M', 'size': 'M', 'color': 'Red', 'material': 'Cotton', 'stock': 4},
			format='json',
		)
		self.assertEqual(var_res.status_code, 201)

		# 4. Promotions (coupon) & checkout discount
		coupon_res = self.client.post(
			'/api/admin/marketing/coupons/',
			{'code': 'SAVE20', 'discount_type': 'percent', 'discount_value': '20.00', 'min_order_amount': '10.00'},
			format='json',
		)
		self.assertEqual(coupon_res.status_code, 201)

		# Place order with coupon via customer
		self.client.force_authenticate(user=self.user)
		self.client.post('/api/cart/add/', {'product_id': self.product.pk, 'quantity': 2}, format='json')
		order_res = self.client.post(
			'/api/orders/create/',
			{**self.checkout_payload(), 'coupon_code': 'SAVE20'},
			format='json',
		)
		self.assertEqual(order_res.status_code, 201)
		order_id = order_res.data['order_id']

		# 2. Order document & Returns/Refunds + restock
		self.client.force_authenticate(user=super_admin)
		doc_res = self.client.get(f'/api/admin/orders/{order_id}/document/?type=invoice')
		self.assertEqual(doc_res.status_code, 200)
		self.assertEqual(doc_res.data['order']['coupon_code'], 'SAVE20')

		ret_res = self.client.post(
			'/api/admin/returns/',
			{'order': order_id, 'reason': 'Wrong size'},
			format='json',
		)
		self.assertEqual(ret_res.status_code, 201)
		ret_id = ret_res.data['id']
		stock_before_restock = Product.objects.get(pk=self.product.pk).stock
		refund_res = self.client.patch(
			f'/api/admin/returns/{ret_id}/',
			{'status': 'refunded', 'restock': True},
			format='json',
		)
		self.assertEqual(refund_res.status_code, 200)
		self.assertEqual(Product.objects.get(pk=self.product.pk).stock, stock_before_restock + 2)

		# 3. CRM customers & moderation
		crm_res = self.client.get('/api/admin/customers/')
		self.assertEqual(crm_res.status_code, 200)
		mod_res = self.client.patch(
			f'/api/admin/customers/{self.user.pk}/',
			{'customer_tier': 'vip'},
			format='json',
		)
		self.assertEqual(mod_res.status_code, 200)
		self.assertEqual(mod_res.data['customer_tier'], 'vip')

		# 5. Analytics & CSV export
		ana_res = self.client.get('/api/admin/analytics/')
		self.assertEqual(ana_res.status_code, 200)
		csv_res = self.client.get('/api/admin/analytics/export/')
		self.assertEqual(csv_res.status_code, 200)
		self.assertIn('Order ID', csv_res.content.decode())

		# 6. Store settings & sub-admin permissions enforcement
		cfg_res = self.client.put(
			'/api/admin/settings/',
			{'hero_title': 'Curated Luxury Essentials', 'tax_rate_percent': '12.00'},
			format='json',
		)
		self.assertEqual(cfg_res.status_code, 200)
		public_cfg = APIClient().get('/api/store-config/')
		self.assertEqual(public_cfg.data['hero_title'], 'Curated Luxury Essentials')

		sub_staff = self.client.post(
			'/api/admin/staff/',
			{
				'username': 'warehouse-sub',
				'email': 'warehouse@example.com',
				'password': 'SubStaff-Vault-4821!',
				'role_label': 'Warehouse Staff',
				'can_manage_products': True,
				'can_manage_orders': True,
				'can_view_analytics': False,
			},
			format='json',
		)
		self.assertEqual(sub_staff.status_code, 201)

		warehouse_user = User.objects.get(username='warehouse-sub')
		self.client.force_authenticate(user=warehouse_user)
		self.assertEqual(self.client.get('/api/admin/catalog/').status_code, 200)
		self.assertEqual(self.client.get('/api/admin/analytics/').status_code, 403)

	@override_settings(
		DEBUG=False,
		EMAIL_HOST='',
		BREVO_API_KEY='xkeysib-test-key',
		RESEND_API_KEY='',
		DEFAULT_FROM_EMAIL='LoyalKart <noreply@example.com>',
	)
	def test_third_party_email_api_fallback_dispatches_verification(self):
		from unittest.mock import MagicMock, patch

		self.user.email = 'verify-me@example.com'
		self.user.save(update_fields=['email'])
		mock_resp = MagicMock()
		mock_resp.status = 201
		mock_resp.__enter__.return_value = mock_resp

		with patch('store.services.urlopen', return_value=mock_resp) as mock_open:
			res = self.client.post('/api/verify-email/resend/')

		self.assertEqual(res.status_code, 200)
		self.assertTrue(mock_open.called)

	@override_settings(
		DEBUG=True,
		EMAIL_HOST='',
		BREVO_API_KEY='xkeysib-local-debug-key',
		RESEND_API_KEY='',
		DEFAULT_FROM_EMAIL='LoyalKart <noreply@example.com>',
	)
	def test_brevo_api_used_before_console_backend_in_debug(self):
		from unittest.mock import MagicMock, patch

		self.user.email = 'local-brevo@example.com'
		self.user.save(update_fields=['email'])
		mock_resp = MagicMock()
		mock_resp.status = 201
		mock_resp.__enter__.return_value = mock_resp

		with patch('store.services.urlopen', return_value=mock_resp) as mock_open:
			res = self.client.post('/api/verify-email/resend/')

		self.assertEqual(res.status_code, 200)
		self.assertTrue(mock_open.called)

	def test_admin_can_delete_seller_product_unrestricted_with_reason(self):
		seller = User.objects.create_user(
			username='seller-mod',
			email='seller-mod@example.com',
			password='Seller-Mod-Password-99!',
		)
		UserProfile.objects.create(user=seller, is_seller=True, store_name='Craft Works')
		seller_prod = Product.objects.create(
			category=self.category,
			seller=seller,
			name='Craft Leather Bag',
			description='Handmade bag',
			price=Decimal('89.00'),
			stock=5,
		)
		order = Order.objects.create(user=self.user, total_amount=Decimal('89.00'))
		OrderItem.objects.create(
			order=order,
			product=seller_prod,
			product_name=seller_prod.name,
			quantity=1,
			price=seller_prod.price,
		)

		admin = User.objects.create_superuser(
			username='super-mod',
			email='supermod@example.com',
			password='Admin-Mod-Password-99!',
		)
		self.client.force_authenticate(user=admin)

		# Deleting a seller product without a reason is rejected
		no_reason = self.client.delete(
			f'/api/admin/catalog/products/{seller_prod.pk}/',
			data={},
			format='json',
		)
		self.assertEqual(no_reason.status_code, 400)
		self.assertTrue(Product.objects.filter(pk=seller_prod.pk).exists())

		# Deleting with a reason succeeds even though an order references it
		mail.outbox.clear()
		with_reason = self.client.delete(
			f'/api/admin/catalog/products/{seller_prod.pk}/',
			data={'reason': 'Misleading material specifications in listing.'},
			format='json',
		)
		self.assertEqual(with_reason.status_code, 200)
		self.assertFalse(Product.objects.filter(pk=seller_prod.pk).exists())
		self.assertTrue(with_reason.data['seller_notified'])
		self.assertEqual(len(mail.outbox), 1)
		self.assertIn('Misleading material specifications', mail.outbox[0].body)

		# Customer order history keeps the product name snapshot intact
		self.client.force_authenticate(user=self.user)
		order_res = self.client.get(f'/api/orders/{order.pk}/')
		self.assertEqual(order_res.status_code, 200)
		self.assertEqual(order_res.data['items'][0]['product_name'], 'Craft Leather Bag')

		# Seller sees the deletion notice in Seller Hub and can dismiss it
		self.client.force_authenticate(user=seller)
		hub_res = self.client.get('/api/seller/products/')
		self.assertEqual(hub_res.status_code, 200)
		notices = hub_res.data['admin_notices']
		self.assertEqual(len(notices), 1)
		self.assertEqual(notices[0]['reason'], 'Misleading material specifications in listing.')

		dismiss_res = self.client.post(
			'/api/seller/notifications/read/',
			{'notice_id': notices[0]['id']},
			format='json',
		)
		self.assertEqual(dismiss_res.status_code, 200)
		self.assertEqual(len(self.client.get('/api/seller/products/').data['admin_notices']), 0)

	def test_delivery_address_crud_default_and_checkout(self):
		# Unauthenticated requests are rejected
		self.assertEqual(APIClient().get('/api/addresses/').status_code, 401)

		self.client.force_authenticate(user=self.user)

		# Invalid mobile number & PIN code are rejected with validation errors
		bad_res = self.client.post(
			'/api/addresses/',
			{
				'full_name': 'Priya Sharma',
				'mobile_number': '123',
				'house_flat_building': 'Flat 402',
				'apartment_society': 'Palm Meadows',
				'street_road': 'MG Road',
				'area_locality': 'Indiranagar',
				'country': 'India',
				'state': 'Karnataka',
				'city': 'Bengaluru',
				'district': 'Bengaluru Urban',
				'pin_code': 'AB',
				'address_type': 'home',
			},
			format='json',
		)
		self.assertEqual(bad_res.status_code, 400)
		self.assertIn('mobile_number', bad_res.data)
		self.assertIn('pin_code', bad_res.data)

		# First address automatically becomes default
		home_res = self.client.post(
			'/api/addresses/',
			{
				'full_name': 'Priya Sharma',
				'mobile_number': '+91 9876543210',
				'alternate_mobile_number': '9123456789',
				'house_flat_building': 'Flat 402, Tower B',
				'apartment_society': 'Palm Meadows Residency',
				'street_road': '100 Feet Road',
				'area_locality': 'Indiranagar',
				'landmark': 'Near Metro Station',
				'country': 'India',
				'state': 'Karnataka',
				'city': 'Bengaluru',
				'district': 'Bengaluru Urban',
				'pin_code': '560038',
				'address_type': 'home',
				'is_default': False,
			},
			format='json',
		)
		self.assertEqual(home_res.status_code, 201)
		self.assertTrue(home_res.data['is_default'])
		self.assertEqual(home_res.data['address_type_label'], 'Home')
		self.assertIn('Flat 402, Tower B', home_res.data['formatted_address'])
		self.assertIn('560038', home_res.data['formatted_address'])
		home_id = home_res.data['id']

		# Second address defaults to False unless requested
		work_res = self.client.post(
			'/api/addresses/',
			{
				'full_name': 'Priya Sharma',
				'mobile_number': '9876543210',
				'house_flat_building': 'Suite 901',
				'apartment_society': 'Prestige Tech Park',
				'street_road': 'Outer Ring Road',
				'area_locality': 'Marathahalli',
				'country': 'India',
				'state': 'Karnataka',
				'city': 'Bengaluru',
				'district': 'Bengaluru Urban',
				'pin_code': '560103',
				'address_type': 'work',
				'is_default': False,
			},
			format='json',
		)
		self.assertEqual(work_res.status_code, 201)
		self.assertFalse(work_res.data['is_default'])
		work_id = work_res.data['id']

		# Edit work address
		patch_res = self.client.patch(
			f'/api/addresses/{work_id}/',
			{'house_flat_building': 'Suite 905, Wing C', 'landmark': 'Opposite EcoSpace'},
			format='json',
		)
		self.assertEqual(patch_res.status_code, 200)
		self.assertIn('Suite 905, Wing C', patch_res.data['formatted_address'])
		self.assertIn('Near Opposite EcoSpace', patch_res.data['formatted_address'])

		# Set work address as default flips previous default off
		default_res = self.client.post(f'/api/addresses/{work_id}/set-default/')
		self.assertEqual(default_res.status_code, 200)
		self.assertTrue(default_res.data['is_default'])
		list_res = self.client.get('/api/addresses/')
		self.assertEqual(list_res.status_code, 200)
		self.assertEqual(list_res.data[0]['id'], work_id)
		self.assertFalse(next(a for a in list_res.data if a['id'] == home_id)['is_default'])

		# Other user cannot inspect, edit, or delete this address
		stranger = User.objects.create_user(username='stranger-addr', password='Password-123!')
		stranger_client = APIClient()
		stranger_client.force_authenticate(user=stranger)
		self.assertEqual(stranger_client.get(f'/api/addresses/{work_id}/').status_code, 404)
		self.assertEqual(stranger_client.delete(f'/api/addresses/{work_id}/').status_code, 404)

		# Use selected address to place an order via existing checkout endpoint
		self.client.post('/api/cart/add/', {'product_id': self.product.pk, 'quantity': 1}, format='json')
		checkout_res = self.client.post(
			'/api/orders/create/',
			{
				'name': default_res.data['full_name'],
				'address': default_res.data['formatted_address'],
				'phone': default_res.data['mobile_number'],
				'payment_method': 'COD',
			},
			format='json',
		)
		self.assertEqual(checkout_res.status_code, 201)
		created_order = self.client.get(f"/api/orders/{checkout_res.data['order_id']}/")
		self.assertEqual(created_order.status_code, 200)
		self.assertIn('Suite 905, Wing C', created_order.data['shipping_address'])
		self.assertEqual(created_order.data['shipping_name'], 'Priya Sharma')
		self.assertEqual(created_order.data['phone_number'], '9876543210')

		# Deleting the current default address promotes remaining address to default
		del_res = self.client.delete(f'/api/addresses/{work_id}/')
		self.assertEqual(del_res.status_code, 200)
		self.assertEqual(len(del_res.data['addresses']), 1)
		self.assertEqual(del_res.data['addresses'][0]['id'], home_id)
		self.assertTrue(del_res.data['addresses'][0]['is_default'])

	def test_signup_otp_verification_resends_limits_and_autologin(self):
		mail.outbox.clear()
		reg = APIClient().post(
			'/api/register/',
			{
				'username': 'otp-shopper',
				'email': 'OtpShopper@Example.com',
				'password': 'Vault-Key-9942!',
				'password2': 'Vault-Key-9942!',
			},
			format='json',
		)
		self.assertEqual(reg.status_code, 201)
		self.assertTrue(reg.data['otp_sent'])
		self.assertEqual(reg.data['email'], 'otpshopper@example.com')
		self.assertEqual(len(mail.outbox), 1)

		otp_match = re.search(r'verification OTP is:\s*(\d{6})', mail.outbox[0].body)
		self.assertIsNotNone(otp_match)
		otp_code = otp_match.group(1)

		# Wrong OTP is rejected and decrements remaining attempts
		bad_otp = '000000' if otp_code != '000000' else '111111'
		wrong = APIClient().post(
			'/api/verify-email/otp/confirm/',
			{'email': 'otpshopper@example.com', 'otp': bad_otp},
			format='json',
		)
		self.assertEqual(wrong.status_code, 400)
		self.assertIn('4 attempts remaining', wrong.data['error'])

		# Resend cooldown blocks immediate resend spam
		cooldown_res = APIClient().post(
			'/api/verify-email/otp/resend/',
			{'email': 'otpshopper@example.com'},
			format='json',
		)
		self.assertEqual(cooldown_res.status_code, 429)

		# Backdate expiry timestamp to simulate cooldown elapsed & resend fresh OTP
		from datetime import timedelta
		from django.utils import timezone
		user = User.objects.get(username='otp-shopper')
		user.userprofile.email_otp_expires_at = timezone.now() + timedelta(minutes=8)
		user.userprofile.save(update_fields=['email_otp_expires_at'])

		mail.outbox.clear()
		resend_res = APIClient().post(
			'/api/verify-email/otp/resend/',
			{'email': 'OTPSHOPPER@example.com'},
			format='json',
		)
		self.assertEqual(resend_res.status_code, 200)
		self.assertEqual(len(mail.outbox), 1)
		new_otp = re.search(r'verification OTP is:\s*(\d{6})', mail.outbox[0].body).group(1)

		# Confirming valid OTP verifies account and returns auto-login JWT tokens
		confirm = APIClient().post(
			'/api/verify-email/otp/confirm/',
			{'email': 'otpshopper@example.com', 'otp': new_otp},
			format='json',
		)
		self.assertEqual(confirm.status_code, 200)
		self.assertTrue(confirm.data['email_verified'])
		self.assertIn('access', confirm.data)
		self.assertIn('refresh', confirm.data)

		user.userprofile.refresh_from_db()
		self.assertTrue(user.userprofile.email_verified)
		self.assertEqual(user.userprofile.email_otp_hash, '')

		# Re-using OTP or already verified account rejects cleanly
		reuse = APIClient().post(
			'/api/verify-email/otp/confirm/',
			{'email': 'otpshopper@example.com', 'otp': new_otp},
			format='json',
		)
		self.assertEqual(reuse.status_code, 400)
