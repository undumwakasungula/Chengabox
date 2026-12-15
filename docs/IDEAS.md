# Developer experience ideas

| Idea | Why it helps | Effort |
|---|---|---|
| Provide a dashboard form that creates a payment with an explicit scenario. (Implemented in Phase A.) | Teams can reproduce an outcome without remembering phone-number suffixes or manually assembling a request. | Small |
| Add a local command that rotates a lost API key without deleting sandbox data. (Implemented in the current developer setup.) | Developers can recover access without recreating their local test database. | Small |
| Add a request log with response status and elapsed time. | Helps small teams diagnose integration mistakes without adding external monitoring. | Medium |
| Add a payment timeline showing state changes and webhook attempts together. | Makes delayed outcomes and retries easier to debug. | Medium |
| Add a USSD flow simulator for local endpoints. | Helps developers test feature-phone menu flows used by customers without real mobile networks. | Large |
