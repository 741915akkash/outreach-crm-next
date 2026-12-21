Organization
     |
     v
Entitlement Resolver
     |
     +---- Subscription status policy
     |
     +---- SubscriptionPlan
     |
     +---- Zod validation
     |
     v
ResolvedEntitlements
     |
     +---- Feature checks
     |
     +---- Limit checks
     |
     v
Application Services

|||||||||||||||||||||||||||||||||||||||||||||||||||||||||
Organization ID
      |
      v
Load organization + current subscription + plan
      |
      v
Resolve subscription policy
      |
      +---- Valid subscription → subscribed plan
      |
      +---- No eligible subscription → FREE plan
      |
      v
Validate features and limits using Zod
      |
      v
ResolvedEntitlements