# Multi-platform Application Foundation

This project provides a reusable application foundation and the business applications built from it. The shared language below separates reusable capabilities from business-specific behavior.

## Language

**Base**:
The reusable application foundation shared by all **Business Apps**, containing cross-platform capabilities and common account contracts but no business-specific domain.
_Avoid_: framework branch, common app

**Business App**:
A complete product built from **Base**, owning its business domain, API contracts, user experience, and choice of **Platform Targets**.
_Avoid_: business branch, template app

**Platform Target**:
A deployable form of a **Business App**: mobile, web, or desktop. Each app selects which targets it publishes.
_Avoid_: client, frontend

**Optional Infra**:
A deployable capability that a **Business App** may adopt when needed, such as a backend and its data store. **Base** does not require a running backend by default.
_Avoid_: built-in server, mandatory backend

**Member**:
The consumer role who uses a fitness **Business App** to discover and purchase fitness services.
_Avoid_: user, customer

**Account**:
The identity used for authentication. One Account can hold both the **Member** and **Operations Admin** roles.
_Avoid_: user, member account

**Operations Admin**:
The staff role who manages the business data and operations of a fitness **Business App**.
_Avoid_: coach, platform administrator

**Store**:
A physical fitness location where **Class Sessions** take place and **Members** present an **Access Pass**.
_Avoid_: branch, venue

**Course**:
A reusable definition of a fitness offering, such as yoga or an aerobic workout. A Course is not a scheduled event.
_Avoid_: class, session

**Class Session**:
A scheduled occurrence of a **Course** at a **Store**, with a specific time, coach, and booking capacity.
_Avoid_: course instance, schedule

**Booking**:
A **Member** reservation for one **Class Session**.
_Avoid_: order, enrollment

**Membership Card**:
A fixed-duration entitlement purchased by a **Member** that permits eligible **Bookings** and entry to eligible **Stores**. It is a digital entitlement, not a physical card.
_Avoid_: subscription, stored-value card

**Membership Order**:
A purchase of a **Membership Card**, including its payment and refund outcome.
_Avoid_: booking, transaction

**Access Pass**:
A short-lived, rotating credential presented by a **Member** to request entry to a **Store**.
_Avoid_: static QR code, membership card

**Access Device**:
The store equipment or administrative interface that validates an **Access Pass** and records the entry result.
_Avoid_: turnstile, scanner
