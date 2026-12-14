from django.db.models.signals import post_save, pre_save
from django.dispatch import receiver

from .models import Order
from .services import create_status_event_and_notify


@receiver(pre_save, sender=Order)
def capture_previous_order_status(sender, instance, **kwargs):
    if instance.pk:
        instance._previous_status = (
            Order.objects.filter(pk=instance.pk).values_list('status', flat=True).first()
        )
    else:
        instance._previous_status = None


@receiver(post_save, sender=Order)
def notify_on_order_status_change(sender, instance, created, **kwargs):
    if getattr(instance, '_skip_status_signal', False):
        return

    if created:
        create_status_event_and_notify(instance, instance.status)
        return

    previous_status = getattr(instance, '_previous_status', None)
    if previous_status and previous_status != instance.status:
        create_status_event_and_notify(instance, instance.status)
