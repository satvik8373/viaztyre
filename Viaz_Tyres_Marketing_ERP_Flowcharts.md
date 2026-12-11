# Viaz Tyres Marketing ERP — Mermaid Workflow Source

## Daily field operations
```mermaid
flowchart TD
 A[Manager creates tour plan] --> B[Assign staff and dealer sequence]
 B --> C[Staff receives notification]
 C --> D{Within work window?}
 D -- No --> E[Wait / show schedule]
 D -- Yes --> F[Staff check-in]
 F --> G[Capture GPS + accuracy + server time]
 G --> H[Start permitted location pings]
 H --> I[Dealer visit check-in]
 I --> J[Visit purpose and outcome]
 J --> K[Submit visit]
 K --> L{Commercial action?}
 L -- Order --> M[Create and submit order]
 L -- Collection --> N[Submit collection]
 L -- Follow-up --> O[Create follow-up]
 L -- None --> P[Next planned dealer]
 M --> P
 N --> P
 O --> P
 P --> Q{Tour complete?}
 Q -- No --> I
 Q -- Yes --> R[Check-out]
 R --> S[Stop tracking and sync summary]
```

## Order lifecycle
```mermaid
flowchart TD
 A[Order draft] --> B[Validate dealer, products, qty, rates]
 B --> C[Calculate line and order totals]
 C --> D[Submit with idempotency key]
 D --> E{Approval threshold applies?}
 E -- Yes --> F[Manager review]
 E -- No --> G[Auto-approve only if configured]
 F --> H{Decision}
 H -- Approve --> I[Approved]
 H -- Reject --> J[Rejected with reason]
 G --> I
 I --> K[Reports]
 J --> K
```

## Collection lifecycle
```mermaid
flowchart TD
 A[Collection submitted] --> B[Pending verification]
 B --> C[Accounts/Admin review]
 C --> D{Valid proof and details?}
 D -- Yes --> E[Verified]
 D -- No --> F[Rejected with reason]
 E --> G[Verified collection KPI]
 E --> H[Reversal request if needed]
 H --> I[Authorized reversal + reason + audit]
```

## Offline sync
```mermaid
flowchart TD
 A[Mobile action] --> B{Network available?}
 B -- Yes --> C[Send API + idempotency key]
 B -- No --> D[Encrypt/store local queue]
 D --> E[Connectivity returns]
 E --> C
 C --> F{Already processed?}
 F -- Yes --> G[Return original server result]
 F -- No --> H[Validate permissions + payload]
 H --> I[Persist transactionally]
 I --> J[Return canonical ID + sync status]
```
