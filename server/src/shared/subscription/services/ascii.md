Organization
    |
    v
Has current subscription?
    |
    +-- No --> Purchase subscription (Checkout)
    |
    +-- Yes
          |
          v
     Subscription status
          |
          +-- ACTIVE ------> Allow plan change
          |
          +-- TRIALING ----> Allow plan change
          |
          +-- Other -------> Reject plan change
                              |
                              v
                       Purchase/reactivate
                       subscription first