Main API Usage Lifecycle

                         INCOMING API REQUEST
                                  |
                                  v
                    +---------------------------+     authenticate.ts
                    | Authenticate the request  | ----------------------->
                    +---------------------------+
                                  |
                                  v
                    +---------------------------+     workspace-context.ts
                    | Resolve organization      |     resolve-execution-context.ts
                    +---------------------------+ ----------------------->
                                  |
                                  v
                    +---------------------------+     reserve-api-usage.ts
                    | RESERVE 1 API REQUEST     |     reserveApiUsage()
                    +---------------------------+ ----------------------->
                                  |
                       +----------+----------+
                       |                     |
                  Quota available       Quota exceeded
                       |                     |
                       v                     v
              Create reservation       Return HTTP 429
                       |                 RATE_LIMITED
                       v
              Execute API handler
                       |
                       v
              Inspect final HTTP status
                       |
                +------+------+
                |             |
              2xx            4xx / 5xx
                |             |
                v             v
          COMMIT USAGE    RELEASE RESERVATION
                |             |
                v             v
        committedRequests  reservedRequests
             +1                 -1
                |             |
                +------+------+
                       |
                       v
                 LIFECYCLE ENDS

        COMMIT:  finalize-api-usage-reservation.ts
                 finalizeApiUsageReservation()

        RELEASE: release-api-usage-reservation.ts
                 releaseApiUsageReservation()





==============================================================================================
Reservation Flow

                  reserveApiUsage()
                         |
                         v
              +------------------------+     reserve-api-usage.ts
              | Lock organization      | ---------------------------->
              +------------------------+
                         |
                         v
              +------------------------+
              | Check existing         |
              | reservation            |
              +------------------------+
                         |
                         v
              +------------------------+
              | Resolve entitlements   |     resolveEntitlements()
              +------------------------+
                         |
                         v
              +------------------------+
              | Resolve usage anchor   |     resolve-api-usage-anchor.ts
              +------------------------+
                         |
                         v
              +------------------------+
              | Calculate usage period |     usage-period.ts
              +------------------------+
                         |
                         v
              +------------------------+
              | Get usage bucket       |     get-usage-bucket.ts
              +------------------------+
                         |
                  Bucket exists?
                    /       \
                  yes       no
                   |         |
                   |         v
                   |   +------------------------+     create-usage-bucket.ts
                   |   | Create usage bucket    | ---------------------------->
                   |   +------------------------+
                   |         |
                   +---------+
                         |
                         v
              +------------------------+
              | Check committed +      |
              | reserved against limit |
              +------------------------+
                         |
                  Within limit?
                    /       \
                  yes       no
                   |         |
                   v         v
          +----------------+  Return RATE_LIMITED
          | Create         |
          | reservation    |
          +----------------+
                   |
                   v
          +------------------------+
          | Increment              |
          | reservedRequests       |
          +------------------------+
                   |
                   v
          Reservation returned

==============================================================================================
Commit Flow

          finalizeApiUsageReservation()
                         |
                         v
              +------------------------+     finalize-api-usage-reservation.ts
              | Lock organization      | ------------------------------------>
              +------------------------+
                         |
                         v
              +------------------------+
              | Find reservation       |
              +------------------------+
                         |
                         v
              +------------------------+
              | Verify organization    |
              | ownership              |
              +------------------------+
                         |
                         v
              +------------------------+
              | Verify RESERVED status |
              | and not expired        |
              +------------------------+
                         |
                         v
              +------------------------+
              | Change status to       |
              | COMMITTED              |
              +------------------------+
                         |
                         v
              +------------------------+
              | reservedRequests - 1   |
              | committedRequests + 1  |
              +------------------------+
                         |
                         v
                 Transaction commits


===========================================================================================
Release Flow


          releaseApiUsageReservation()
                         |
                         v
              +------------------------+     release-api-usage-reservation.ts
              | Lock organization      | ----------------------------------->
              +------------------------+
                         |
                         v
              +------------------------+
              | Find reservation       |
              +------------------------+
                         |
                         v
              +------------------------+
              | Verify organization    |
              | ownership              |
              +------------------------+
                         |
                         v
              +------------------------+
              | Verify RESERVED status |
              +------------------------+
                         |
                         v
              +------------------------+
              | Change status to       |
              | RELEASED               |
              +------------------------+
                         |
                         v
              +------------------------+
              | reservedRequests - 1   |
              +------------------------+
                         |
                         v
                 Transaction commits


================================================================================================
Expired Reservation Reconciliation


          reconcileApiUsageReservations()
                         |
                         v
              +------------------------+     reconcile-api-usage-reservations.ts
              | Find expired RESERVED  | ------------------------------------->
              | reservations           |
              +------------------------+
                         |
                         v
              +------------------------+
              | Select up to 50        |
              | oldest expired records |
              +------------------------+
                         |
                         v
              +------------------------+
              | Process each record    |
              | sequentially           |
              +------------------------+
                         |
                         v
              +------------------------+
              | Lock organization      |
              +------------------------+
                         |
                         v
              +------------------------+
              | Conditional update:    |
              | RESERVED -> RELEASED   |
              +------------------------+
                         |
                  Updated one row?
                    /       \
                  yes       no
                   |         |
                   v         v
          +----------------+  Skip record
          | Decrement      |
          | reservedRequests|
          +----------------+
                   |
                   v
              Record released

       If processing fails:
       - The transaction rolls back.
       - The error is recorded for that item.
       - The expired reservation remains eligible
         for a later reconciliation run.



=========================================================================================================
Finalized Reservation Cleanup


             cleanupApiUsageReservations()
                         |
                         v
              +------------------------+     cleanup-api-usage-reservations.ts
              | Calculate 90-day       | ----------------------------------->
              | retention cutoff       |
              +------------------------+
                         |
                         v
              +------------------------+
              | Find old finalized     |
              | reservations           |
              +------------------------+
                         |
                         v
              +------------------------+
              | Select up to 500       |
              | records                |
              +------------------------+
                         |
                         v
              +------------------------+
              | Delete selected        |
              | finalized reservations |
              +------------------------+
                         |
                         v
              +------------------------+
              | More eligible records? |
              +------------------------+
                    |           |
                   yes         no
                    |           |
                    v           v
              Next batch      Finish

       Usage buckets and aggregate counters are retained.