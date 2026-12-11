# Make a clean break from T3 Code product compatibility

The new `base` will reuse selected client technology and platform code from T3 Code, but it will not preserve T3 Code's data, APIs, configuration, coding-agent domains, or branding. Existing SQLite data and Effect RPC compatibility are explicitly out of scope.

We chose a clean break over incrementally adapting the old product because retaining compatibility would keep agent-specific domain assumptions in a foundation intended for unrelated business apps. Selected shell, navigation, design, internationalization, and platform code will still be reused where it has no dependency on those domains.
