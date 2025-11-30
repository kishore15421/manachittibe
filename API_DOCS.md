# ManaChitti Backend API Endpoints

Base URL: `http://localhost:4000`

All API routes are namespaced under `/api/v1`. Request and response bodies are JSON unless otherwise noted. Authentication uses JWT Bearer tokens signed with `JWT_SECRET` (`Authorization: Bearer <token>`).

## Health Check

- **GET `/health`**
  - **Description:** Basic liveness probe.
  - **Auth:** Not required.
  - **Response:** `200 OK`
    ```json
    { "status": "ok" }
    ```

## Auth

- **POST `/api/v1/auth/login`**
  - **Description:** Authenticate a user.
  - **Auth:** Not required.
  - **Request Body:**
    ```json
    {
      "email": "owner@tenant.com",
      "password": "PlainTextPassword"
    }
    ```
  - **Success Response:** `200 OK`
    ```json
    {
      "token": "jwt-token-string",
      "user": {
        "id": "user_cuid",
        "email": "owner@tenant.com",
        "tenantId": "tenant_cuid",
        "role": "OWNER",
        "avatarUrl": "/uploads/photo-1700000000.png"
      }
    }
    ```
  - **Failure Responses:**
    - `400 Bad Request` - missing email or password.
    - `401 Unauthorized` - invalid credentials.

## Tenants

- **POST `/api/v1/tenants`**
  - **Description:** Provision a new tenant and its OWNER user (with optional logo upload).
  - **Auth:** Not required (public signup).
  - **Request:** `multipart/form-data`
    - Fields:
      - `name` (required, string)
      - `slug` (required, string)
      - `adminEmail` (required, string)
      - `adminPassword` (required, string)
      - `subscriptionId` (required, string; used as planCode)
      - `subscriptionStatus` (optional, string; default `ACTIVE`)
      - `adminDisplayName` (optional, string)
      - `adminPhone` (optional, string)
      - `stateId` (optional, must exist in Settings)
      - `districtId` (optional, must belong to stateId if both sent)
      - `pincodeId` (optional, must belong to district/state if provided)
      - `logo` (optional, image file)
    - Example JSON part:
      ```json
      {
        "name": "Sample Organiser",
        "slug": "sample-organiser",
        "adminEmail": "owner@sample.com",
        "adminPassword": "StrongPassword123"
      }
      ```
  - **Success Response:** `201 Created`
    ```json
    {
      "tenant": {
        "id": "tenant_cuid",
        "name": "Sample Organiser",
        "slug": "sample-organiser",
        "logoUrl": "/uploads/logo-1700000000.png",
        "state": { "id": "state_cuid", "name": "Telangana", "code": "TG" },
        "district": { "id": "district_cuid", "name": "Hyderabad", "code": "HYD", "stateId": "state_cuid" },
        "pincode": { "id": "pincode_cuid", "code": "500001", "districtId": "district_cuid" }
      },
      "admin": {
        "id": "user_cuid",
        "email": "owner@sample.com",
        "tenantId": "tenant_cuid",
        "role": "OWNER",
        "avatarUrl": null
      }
    }
    ```
  - **Failure Responses:** `400 Bad Request` (missing fields, invalid location linkage, or invalid file), `409 Conflict` (duplicate slug), `500 Server Error` with message.

- **POST `/api/v1/tenants/:id/logo`**
  - **Description:** Upload tenant logo image.
  - **Auth:** Required - requester must belong to tenant `:id` and be `OWNER` or `ADMIN`.
  - **Request:** `multipart/form-data` with field `logo` (image file). No JSON body.
  - **Success Response:** `200 OK`
    ```json
    {
      "id": "tenant_cuid",
      "name": "Sample Organiser",
      "logoUrl": "/uploads/logo-1700000000.png"
    }
    ```
  - **Failure Responses:** `400 Bad Request` (no file), `403 Forbidden`, `401 Unauthorized`.

- **DELETE `/api/v1/tenants/:id`**
  - **Description:** Delete a tenant and its related data.
  - **Auth:** Required (`SUPER_ADMIN`).
  - **Success Response:** `200 OK`
    ```json
    { "message": "Tenant deleted" }
    ```
  - **Failure Responses:** `403 Forbidden`, `404 Not Found`, `500 Server Error`.

## Users

- **POST `/api/v1/users/:id/photo`**
  - **Description:** Upload/replace a user avatar.
  - **Auth:** Required. Allowed if requester is the user `:id` or an `OWNER/ADMIN` of the same tenant.
  - **Request:** `multipart/form-data` with field `photo` (image file).
  - **Success Response:** `200 OK`
    ```json
    {
      "id": "user_cuid",
      "email": "member@tenant.com",
      "avatarUrl": "/uploads/photo-1700000000.png",
      "tenantId": "tenant_cuid",
      "role": "MEMBER"
    }
    ```
  - **Failure Responses:** `400 Bad Request` (no file), `403 Forbidden`, `404 Not Found`, `401 Unauthorized`.

## Groups

- **POST `/api/v1/groups`**
  - **Description:** Create a group (optional photo).
  - **Auth:** Required (`OWNER`, `ADMIN`, `STAFF`, `SUPER_ADMIN`).
  - **Request:** `multipart/form-data`
    - Fields:
      - `tenantId` (required for SUPER_ADMIN, otherwise implied)
      - `name` (required)
      - `code` (optional)
      - `monthlyContribution` (required, number)
      - `chitAmount` (required, number)
      - `modelType` (required, string)
      - `chitDate` (required, date string; dues are determined from this date)
      - `paymentCashEnabled` (optional, boolean; default `true`)
      - `paymentUpiId` (optional, string)
      - `paymentUpiNumber` (optional, string)
      - `photo` (optional, image file)
  - **Success Response:** `201 Created`
    ```json
    {
      "id": "group_cuid",
      "tenantId": "tenant_cuid",
      "name": "Monthly Super Chit",
      "code": "G-001",
      "monthlyContribution": 5000,
      "chitAmount": 100000,
      "modelType": "STANDARD",
      "status": "ACTIVE",
      "paymentCashEnabled": true,
      "paymentUpiId": "org@upi",
      "paymentUpiNumber": "9876543210",
      "paymentScannerUrl": null,
      "photoUrl": "/uploads/photo-1700000000.png"
    }
    ```
  - **Failure Responses:** `400 Bad Request` (missing/invalid fields or non-image), `409 Conflict` (limits exceeded), `500 Server Error` with message.

- **POST `/api/v1/groups/:id/photo`**
  - **Description:** Upload chit group photo.
  - **Auth:** Required. Requester must belong to same tenant as the group.
  - **Request:** `multipart/form-data` with field `photo` (image file).
  - **Success Response:** `200 OK`
    ```json
    {
      "id": "group_cuid",
      "name": "Monthly Super Chit",
      "photoUrl": "/uploads/photo-1700000000.png"
    }
    ```
  - **Failure Responses:** `400 Bad Request` (no file), `403 Forbidden`, `404 Not Found`, `401 Unauthorized`.

- **GET `/api/v1/groups/:id/payment-methods`**
  - **Description:** Fetch configured payment options (Cash/UPI) for a group.
  - **Auth:** Required. Allowed for members of the group or tenant admins/staff; SUPER_ADMIN bypasses tenant checks.
  - **Success Response:** `200 OK`
    ```json
    {
      "groupId": "group_cuid",
      "name": "Monthly Super Chit",
      "paymentMethods": {
        "cashEnabled": true,
        "upiId": "org@upi",
        "upiNumber": "9876543210",
        "scannerImageUrl": "https://cdn.example.com/groups/payment-qr.png"
      }
    }
    ```

- **PUT `/api/v1/groups/:id/payment-methods`**
  - **Description:** Update payment options for a group (Cash toggle, UPI ID/Number, scanner image/URL).
  - **Auth:** Required (`OWNER`, `ADMIN`, `STAFF`, `SUPER_ADMIN`).
  - **Request:** `multipart/form-data`
    - Fields: `paymentCashEnabled` (bool), `paymentUpiId` (string), `paymentUpiNumber` (string), `paymentScannerUrl` (string), `removeScannerImage` (bool), `scannerImage` (image file).
  - **Success Response:** `200 OK` - same shape as the GET response.
  - **Failure Responses:** `400 Bad Request` (no fields sent or invalid file), `403 Forbidden`, `404 Not Found`.

## Payments & Collections

- **GET `/api/v1/groups/:groupId/payment-requests`**
  - **Description:** List member payment submissions for a group (filterable by `status` or `periodMonth`).
  - **Auth:** Required. Members only see their own submissions; tenant admins/staff and SUPER_ADMIN can see all for the group.
  - **Response:** `200 OK` with `data` array of payment requests (includes membership + user info) and `meta` pagination.

- **POST `/api/v1/groups/:groupId/payment-requests`**
  - **Description:** Member submits a payment against a collection period using configured methods.
  - **Auth:** Required (member of the group; admins can also file on behalf of a member).
  - **Request:** `multipart/form-data`
    - Fields: `membershipId` (required), `periodMonth` (required, `YYYY-MM`), `amount` (required, number), `method` (`CASH`, `UPI_ID`, `UPI_NUMBER`, `SCANNER_IMAGE`), `utrNumber` (required for UPI methods), `remark` (required for cash), `screenshot` (optional image proof).
  - **Success Response:** `201 Created` - payment request with status `PENDING`.
  - **Failure Responses:** `400 Bad Request` (missing/invalid fields), `403 Forbidden`, `404 Not Found`, `409 Conflict` (pending request already exists for that period).

- **POST `/api/v1/payment-requests/:paymentRequestId/decision`**
  - **Description:** Group admin reviews a payment request (approve/reject). Approving updates the member's collection ledger and dues for that period.
  - **Auth:** Required (`OWNER`, `ADMIN`, `STAFF`, `SUPER_ADMIN`).
  - **Request Body:**
    ```json
    { "action": "APPROVE" }
    ```
    or
    ```json
    { "action": "REJECT", "rejectionReason": "Invalid UTR" }
    ```
  - **Success Response:** `200 OK` - updated payment request (status `APPROVED` or `REJECTED`). If approved, the corresponding collection `amountPaid` and status are recalculated.
  - **Failure Responses:** `400 Bad Request` (already reviewed/invalid action), `403 Forbidden`, `404 Not Found`.

## Members

- **POST `/api/v1/members`**
  - **Description:** Create a member user (optional photo).
  - **Auth:** Required (`OWNER`, `ADMIN`, `STAFF`, `SUPER_ADMIN`).
  - **Request:** `multipart/form-data`
    - Fields:
      - `tenantId` (required for SUPER_ADMIN, otherwise implied)
      - `displayName` (required)
      - `email` (required)
      - `phone` (optional)
      - `groups` (optional array of group IDs)
      - `photo` (optional, image file)
  - **Success Response:** `201 Created`
    ```json
    {
      "member": {
        "id": "user_cuid",
        "email": "member@tenant.com",
        "displayName": "Member Name",
        "phone": "9876543210",
        "avatarUrl": "/uploads/photo-1700000000.png",
        "tenantId": "tenant_cuid",
        "tenant": { "id": "tenant_cuid", "name": "Sample Organiser" },
        "memberships": [
          {
            "id": "membership_cuid",
            "group": { "id": "group_cuid", "name": "Monthly Super Chit" }
          }
        ]
      }
    }
    ```
- **Failure Responses:** `400 Bad Request` (missing/invalid fields or non-image), `403 Forbidden`, `500 Server Error` with message.

## Settings

- **GET `/api/v1/settings/payment-statuses`**
  - **Description:** List payment status options (e.g., Pending, Paid, Partially Paid).
  - **Auth:** Required (`SUPER_ADMIN`).

- **POST `/api/v1/settings/payment-statuses`**
  - **Description:** Create a payment status.
  - **Auth:** Required (`SUPER_ADMIN`).
  - **Request Body:**
    ```json
    { "name": "Pending", "code": "PENDING", "description": "Awaiting payment", "isDefault": true }
    ```
  - **Failure Responses:** `409 Conflict` on duplicate name/code.

- **PATCH `/api/v1/settings/payment-statuses/:id`**
  - **Description:** Update a payment status (name/code/description/isDefault).
  - **Auth:** Required (`SUPER_ADMIN`).

- **DELETE `/api/v1/settings/payment-statuses/:id`**
  - **Description:** Delete a payment status.
  - **Auth:** Required (`SUPER_ADMIN`).

- **POST `/api/v1/settings/subscriptions`**
  - **Description:** Create subscription (admin-only).
  - **Auth:** Required (`SUPER_ADMIN`).
  - **Request Body:**
    ```json
    {
      "tenantId": "tenant_cuid",
      "planCode": "STANDARD",
      "status": "ACTIVE",
      "startedAt": "2025-01-01T00:00:00.000Z",
      "expiresAt": "2025-12-31T00:00:00.000Z",
      "upToGroups": 10,
      "upToMembers": 200,
      "subscriptionAmount": 4999,
      "perMemberAmount": 299,
      "externalCustomerId": "cust_123",
      "externalSubscriptionId": "sub_123",
      "popular": true
    }
    ```
- **Required fields:** `planCode`, `status`, `startedAt`, `upToGroups`, `upToMembers`, `subscriptionAmount` (tenantId optional, perMemberAmount optional)
  - **Success Response:** `201 Created` - subscription object.
