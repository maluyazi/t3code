# Separate Base, business apps, and optional infrastructure

We will maintain a long-lived `base` branch and one long-lived `app/<business>` branch per product. Common changes move from a business into `base` first and then out to other business branches; whole business branches are never merged back. Each business branch contains all of its platform targets. Backends are optional infrastructure modules rather than a requirement of `base`, with Go and MongoDB provided as the first optional stack.

This deliberately favors isolated product evolution over keeping every app in one trunk. The one-way sync rule is required to prevent business domains and cross-business dependencies from leaking into the foundation.
