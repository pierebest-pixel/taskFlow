"""Facturation : Stripe Checkout + Customer Portal + webhooks.

Sans clé Stripe configurée, l'application fonctionne en "mode démo" :
le passage au plan Pro est immédiat et gratuit (utile en dev).
"""

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..deps import count_members_and_pending, get_current_user, get_membership, plan_limits
from ..models import Membership, Plan, Project, Role, User, Workspace
from ..schemas import BillingOut, CheckoutOut

router = APIRouter(prefix="/api", tags=["billing"])


def _require_owner(m: Membership) -> None:
    if m.role != Role.owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Seul le propriétaire gère la facturation")


@router.get("/workspaces/{workspace_id}/billing", response_model=BillingOut)
def billing_info(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ws = get_membership(db, user, workspace_id).workspace
    return BillingOut(
        plan=ws.plan,
        stripe_enabled=get_settings().stripe_enabled,
        limits=plan_limits(ws),
        usage={
            "projects": db.scalar(select(func.count()).select_from(Project).where(Project.workspace_id == ws.id)) or 0,
            "members": count_members_and_pending(db, ws),
        },
    )


@router.post("/workspaces/{workspace_id}/billing/checkout", response_model=CheckoutOut)
def checkout(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = get_settings()
    m = get_membership(db, user, workspace_id)
    _require_owner(m)
    ws = m.workspace
    success_url = f"{s.frontend_url}/app/w/{ws.id}/billing?success=1"

    if not s.stripe_enabled:
        ws.plan = Plan.pro
        db.commit()
        return CheckoutOut(url=success_url)

    stripe.api_key = s.stripe_secret_key
    if not ws.stripe_customer_id:
        customer = stripe.Customer.create(email=user.email, name=ws.name, metadata={"workspace_id": ws.id})
        ws.stripe_customer_id = customer.id
        db.commit()
    session = stripe.checkout.Session.create(
        mode="subscription",
        customer=ws.stripe_customer_id,
        line_items=[{"price": s.stripe_price_pro, "quantity": 1}],
        success_url=success_url,
        cancel_url=f"{s.frontend_url}/app/w/{ws.id}/billing?canceled=1",
        client_reference_id=str(ws.id),
        metadata={"workspace_id": ws.id},
    )
    return CheckoutOut(url=session.url)


@router.post("/workspaces/{workspace_id}/billing/portal", response_model=CheckoutOut)
def portal(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = get_settings()
    m = get_membership(db, user, workspace_id)
    _require_owner(m)
    ws = m.workspace
    return_url = f"{s.frontend_url}/app/w/{ws.id}/billing"

    if not s.stripe_enabled:
        # Mode démo : "gérer l'abonnement" = repasser en gratuit
        ws.plan = Plan.free
        db.commit()
        return CheckoutOut(url=return_url)

    if not ws.stripe_customer_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Aucun abonnement Stripe pour cet espace")
    stripe.api_key = s.stripe_secret_key
    session = stripe.billing_portal.Session.create(customer=ws.stripe_customer_id, return_url=return_url)
    return CheckoutOut(url=session.url)


@router.post("/billing/webhook", include_in_schema=False)
async def stripe_webhook(request: Request, db: Session = Depends(get_db)):
    s = get_settings()
    if not s.stripe_enabled:
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    payload = await request.body()
    try:
        event = stripe.Webhook.construct_event(payload, request.headers.get("stripe-signature", ""), s.stripe_webhook_secret)
    except (ValueError, stripe.SignatureVerificationError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Signature invalide")

    obj = event["data"]["object"]
    etype = event["type"]

    if etype == "checkout.session.completed":
        ws = db.get(Workspace, int(obj.get("client_reference_id") or 0))
        if ws:
            ws.plan = Plan.pro
            ws.stripe_subscription_id = obj.get("subscription")
            ws.stripe_customer_id = obj.get("customer") or ws.stripe_customer_id
            db.commit()
    elif etype in ("customer.subscription.updated", "customer.subscription.deleted"):
        ws = db.scalar(select(Workspace).where(Workspace.stripe_customer_id == obj.get("customer")))
        if ws:
            active = etype == "customer.subscription.updated" and obj.get("status") in ("active", "trialing")
            ws.plan = Plan.pro if active else Plan.free
            ws.stripe_subscription_id = obj.get("id") if active else None
            db.commit()
    return {"received": True}
