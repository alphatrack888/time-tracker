# Time Tracker API Documentation

## Table of Contents
1. [Overview](#overview)
2. [Base URL](#base-url)
3. [Authentication](#authentication)
4. [User Roles](#user-roles)
5. [Common Response Format](#common-response-format)
6. [Error Handling](#error-handling)
7. [API Endpoints](#api-endpoints)
   - [Authentication](#authentication-endpoints)
   - [User Management](#user-management)
   - [Time Tracking](#time-tracking)
   - [Project Management](#project-management)
   - [Leave Management](#leave-management)
   - [Leave Balance](#leave-balance)
   - [Dashboard](#dashboard)
   - [Subscriptions](#subscriptions)
   - [Public Content](#public-content)
   - [Notifications](#notifications)
   - [Device Tokens](#device-tokens)
   - [Notification Preferences](#notification-preferences)
   - [Gallery](#gallery)
   - [Notes](#notes)
   - [Payroll](#payroll)
   - [Packages](#packages)
   - [Employee Access Requests](#employee-access-requests)

## Overview

The Time Tracker API is a comprehensive RESTful API for managing employee time tracking, project management, leave management, and subscription services. It supports multiple user roles and provides extensive functionality for workforce management.

## Base URL

```
http://localhost:3000/api/v1
```

## Authentication

The API uses JWT (JSON Web Token) for authentication. Include the token in the Authorization header:

```
Authorization: Bearer <your-jwt-token>
```

## User Roles

- `SUPER_ADMIN`: System administrator with full access
- `ADMIN`: Administrative user with elevated permissions
- `COMPANY`: Company owner/manager
- `EMPLOYEES`: Regular employee users

## Common Response Format

### Success Response
```json
{
  "statusCode": 200,
  "success": true,
  "message": "Operation successful",
  "data": {}
}
```

### Error Response
```json
{
  "statusCode": 400,
  "success": false,
  "message": "Error message",
  "errorMessages": [
    {
      "path": "field_name",
      "message": "Specific error message"
    }
  ]
}
```

## Error Handling

### Common HTTP Status Codes
- `200`: Success
- `201`: Created
- `400`: Bad Request
- `401`: Unauthorized
- `403`: Forbidden
- `404`: Not Found
- `500`: Internal Server Error

---

# API Endpoints

## Authentication Endpoints

### 1. User Login
**POST** `/auth/login`

**Description:** Authenticate user with email/phone and password

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response:**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "Login successful",
  "data": {
    "accessToken": "jwt-token",
    "refreshToken": "refresh-token",
    "role": "company"
  }
}
```

### 2. Admin Login
**POST** `/auth/admin-login`

**Description:** Special login endpoint for admin users

**Request Body:**
```json
{
  "email": "admin@example.com",
  "password": "adminpassword"
}
```

### 3. User Signup
**POST** `/auth/signup`

**Description:** Create a new user account (requires SUPER_ADMIN or COMPANY role)

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: multipart/form-data`

**Request Body (Form Data):**
```
data:{
  name: "John Doe"
  email: "john@example.com"
  password: "password123"
  role: "employees or company"
  phone: "+1234567890"
  address: "Address"
}
images: [file] (optional)
```

### 4. Verify Account
**POST** `/auth/verify-account`

**Description:** Verify user account with OTP

**Request Body:**
```json
{
  "email": "user@example.com",
  "oneTimeCode": "123456"
}
```
**Response Body:**
```json
{
    "statusCode": 200,
    "success": true,
    "message": "OTP verified successfully, please reset your password.",
    "data": {
        "token": "87a068d9c3fab1088b2274ba89fbda3c8ccead3202bf5fbb80b377a20ebda39d"
    }
}
```

### 5. Forget Password
**POST** `/auth/forget-password`

**Description:** Request password reset

**Request Body:**
```json
{
  "email": "user@example.com"
}
```
**Response Body:**
```json
{
    "statusCode": 200,
    "success": true,
    "message": "An OTP has been sent to your wijiciv379@iotrama.com. Please verify your email.",
    "data": "OTP sent successfully."
}
```

### 6. Reset Password
**POST** `/auth/reset-password`

**Description:** Reset password with new credentials
**Headers:**
- `Authorization: Bearer <temp-token> from verify account response`
**Request Body:**
```json
{
  "newPassword": "newpassword123",
  "confirmPassword": "newpassword123"
}
```
**Response Body:**
```json
{
    "statusCode": 200,
    "success": true,
    "message": "Password reset successfully, please login now.",
    "data": {
        "message": "Password reset successfully"
    }
}
```

### 7. Resend OTP
**POST** `/auth/resend-otp`

**Description:** Resend verification OTP

**Headers:**
- `Authorization: Bearer <temp-token>`

**Request Body:**
```json
{
    "email": "wijiciv379@iotrama.com",
    "authType": "createAccount"
    // "authType": "resetPassword"
}
```
**Response Body:**
```json
{
    "statusCode": 200,
    "success": true,
    "message": "An OTP has been sent to your wijiciv379@iotrama.com. Please verify your email."
}
```
### 8. Change Password
**POST** `/auth/change-password`

**Description:** Change user password (requires authentication)

**Headers:**
- `Authorization: Bearer <token>`

**Request Body:**
```json
{
  "currentPassword": "oldpassword",
  "newPassword": "newpassword123",
  "confirmPassword": "newpassword123"
}
```
**Response Body:**
```json
{
    "statusCode": 200,
    "success": true,
    "message": "Password changed successfully",
    "data": {
        "message": "Password changed successfully"
    }
}
```

### 9. Delete Account
**DELETE** `/auth/delete-account`

**Description:** Delete user account

**Headers:**
- `Authorization: Bearer <token>`

**Request Body:**
```json
{
  "password": "userpassword"
}
```
**Response Body:**
```json
{
    "statusCode": 200,
    "success": true,
    "message": "Account deleted successfully",
    "data": {
        "message": "Account deleted successfully"
    }
}
```

**What deletion does:** the account is set to `DELETED` and its personal data is erased: name, email (replaced with a placeholder), phone, profile photo, address, designation, location and push device tokens. Time, leave and project records stay with the company, no longer linked to the person's details. The account can no longer sign in.

### 9a. Delete Account (public, web)
**POST** `/auth/delete-account/public`

**Description:** Lets an employee delete their account without the app, using email and password. It backs the public page `/delete-account` on the company dashboard, which is the URL to give Google Play. Employees only. Rate limited to 10 requests per 15 minutes per IP.

**Request Body:**
```json
{
  "email": "employee@example.com",
  "password": "userpassword"
}
```

**Errors:**
- `400` `DELETE_ACCOUNT_INVALID_CREDENTIALS`: wrong password or unknown email (the same message for both)
- `403` `DELETE_ACCOUNT_NOT_EMPLOYEE`: a company or admin account
- `429`: too many attempts

### 10. Refresh Token
**POST** `/auth/refresh-token`

**Description:** Get new access token using refresh token

**Request Body:**
```json
{
  "refreshToken": "refresh-token-here"
}
```
**Response Body:**
```json
{

    "statusCode": 200,
    "success": true,
    "message": "Token refreshed successfully",
    "data": {
        "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiY29tcGFueSIsIm5hbWUiOiJBc2FkdXp6YW1hbiIsImVtYWlsIjoid2lqaWNpdjM3OUBpb3RyYW1hLmNvbSIsImlhdCI6MTc1NjE2NTg5NiwiZXhwIjoxNzU3MDI5ODk2fQ.MxxghwxTRJnArFFgy7TB98BKxuXs5qDha6uu15k1Sj4"
    }

}
```

---

## User Management

### 1. Get All Users
**GET** `/user`

**Description:** Retrieve all users with pagination and filtering

**Headers:**
- `Authorization: Bearer <token>`

**Query Parameters:**
- `page`: Page number (optional)
- `limit`: Items per page (optional)
- `search`: Search term (optional)
- `role`: exact-match filter, e.g. `role=company` or `role=employee` (optional)
- `company`: exact-match filter by company id, e.g. `role=employee&company=<companyId>` for one company's employee list (optional, added Phase 8). For a COMPANY/EMPLOYEES caller this is redundant with — never a way around — their own automatic company scoping; meaningful mainly for ADMIN/SUPER_ADMIN, who otherwise see every user.

**Response:**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "Users retrieved successfully",
  "data": {
     "meta": {
        "page": 1,
        "limit": 10,
        "total": 4,
        "totalPages": 1
    },
    "data": []
  }
}
```

### 2. Get User Profile
**GET** `/user/profile`

**Description:** Get current user's profile

**Headers:**
- `Authorization: Bearer <token>`

**Response:**
```json
{
    "statusCode": 200,
    "success": true,
    "message": "Profile retrieved successfully",
    "data": {
        "_id": "68a4d83f2756fe079b9366b7",
        "name": "SparkTech Agency",
        "email": "asaduzzaman193146@gmail.com",
        "phone": "+880 18891265",
        "status": "active",
        "verified": true,
        "role": "company",
        "address": "Dhaka-1212",
        "location": {
            "type": "Point",
            "coordinates": [
                0,
                0
            ]
        },
        "createdAt": "2025-08-19T20:02:07.359Z",
        "updatedAt": "2025-08-21T00:05:59.661Z",
        "__v": 0,
        "stripeCustomerId": "cus_StmO0GYHwatUYG",
        "subscriptionExpiresAt": "2026-08-19T23:59:30.000Z",
        "subscriptionStatus": "active",
        "subscriptionTier": "basic",
        "trialUsed": false
    }
}
```

### 3. Update Profile
**PATCH** `/user/profile`

**Description:** Update user profile

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: multipart/form-data`

**Request Body (Form Data):**
```
data: {
    "name": "Updated Name",
    "email": "updated@example.com",
    "phone": "+1234567890",
    "timezone": "America/New_York"
}
images: [file] (optional)
```

**`timezone`** (Phase 6, optional): must be a real IANA timezone identifier (e.g. `"America/New_York"`, `"Asia/Tokyo"`) — validated against `Intl.supportedValuesOf('timeZone')`, rejected with `400` otherwise. Mainly meaningful for COMPANY-role accounts: the daily overtime sweep uses it to determine that company's local calendar-day boundaries. Falls back to UTC wherever unset.

**Response:**
```json
{
    "statusCode": 200,
    "success": true,
    "message": "Profile updated successfully",
    "data": "Profile updated successfully."
}
```

### 4. Get Single User
**GET** `/user/:id`

**Description:** Get specific user by ID

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: User ID

### 5. Get Working Hours Summary
**GET** `/user/working-hours-summary`

**Description:** Get working hours summary for today, this week, and this month

**Headers:**
- `Authorization: Bearer <token>`

**Query Parameters:**
- `date`: Date in YYYY-MM-DD format (optional)

**Response:**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "Working hours summary retrieved successfully",
  "data": {
    "today": 8.5,
    "thisWeek": 42.5,
    "thisMonth": 180.25
  }
}
```

### 6. Get Break Hours Chart
**GET** `/user/break-hours-chart`

**Description:** Get break hours for last 7 days in bar chart format

**Headers:**
- `Authorization: Bearer <token>`

**Response:**
```json
{
    "statusCode": 200,
    "success": true,
    "message": "Break hours chart data retrieved successfully",
    "data": {
        "Wed": 0,
        "Thu": 0.19,
        "Fri": 0,
        "Sat": 0,
        "Sun": 0,
        "Mon": 0.01,
        "Tue": 0
    }
}
```

### 7. Get Today's Break Periods
**GET** `/user/todays-break-periods`

**Description:** Get detailed break periods for today

**Headers:**
- `Authorization: Bearer <token>`

**Query Parameters:**
- `date`: Date in YYYY-MM-DD format (optional)

**Response:**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "Today's break periods retrieved successfully",
  "data": {
    "date": "2024-01-15",
    "totalBreakPeriods": 3,
    "totalBreakTime": 90,
    "breakPeriods": [
      {
        "projectName": "Project A",
        "startTime": "2024-01-15T10:00:00Z",
        "endTime": "2024-01-15T10:15:00Z",
        "durationMinutes": 15,
        "durationHours": 0.25
      }
    ]
  }
}
```

---

## Time Tracking

### 1. Start Timer
**POST** `/timetracker/start`

**Description:** Start a new time tracking session

**Headers:**
- `Authorization: Bearer <token>`

**Request Body:**
```json
{
    "project": "68acbccced43325323ea74e8",
    "location": {
        "lat": 40.7128,
        "lng": -74.0060
    }
}
```

**Response:**
```json
{
    "statusCode": 200,
    "success": true,
    "message": "Timer started",
    "data": "Time tracking started successfully."
}
```

### 2. Pause Timer
**POST** `/timetracker/pause/:sessionId`

**Description:** Pause an active time tracking session

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `sessionId`: Time session ID

**Request Body:**
```json
{
    "location": {
        "lat": 40.7128,
        "lng": -74.0060
    }
}
```

**Response:**
```json
{
    "statusCode": 200,
    "success": true,
    "message": "Timer paused",
    "data": "Timer paused successfully."
}
```

### 3. Resume Timer
**POST** `/timetracker/resume/:sessionId`

**Description:** Resume a paused time tracking session

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `sessionId`: Time session ID

**Body:**
```json
{
    "location": {
        "lat": 40.7128,
        "lng": -74.0060
    }
}
```

### 4. Stop Timer
**POST** `/timetracker/stop/:sessionId`

**Description:** Stop and finalize a time tracking session

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `sessionId`: Time session ID

**Request Body:**
```json
{
    "location": {
        "lat": 40.7128,
        "lng": -74.0060
    }
}
```

### 5. Get Daily Summary
**GET** `/timetracker/summary`

**Description:** Get daily time tracking summary

**Headers:**
- `Authorization: Bearer <token>`

**Query Parameters:**
- `date`: Date in YYYY-MM-DD format (optional, defaults to today)
- `project`: Project ID 

**Response:**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "Daily summary retrieved successfully",
  "data": {
    "date": "2024-01-15",
    "totalTime": 28800000,
    "totalTimeInHours": 8,
    "totalBreakInHours": 1.5,
    "overtime": 0,
    "sessions": []
  }
}
```

### 6. Add Periodic Location
**POST** `/timetracker/location`

**Description:** Add location data during time tracking

**Headers:**
- `Authorization: Bearer <token>`

**Request Body:**
```json
{
  "sessionId": "session-id",
  "location": {
    "lat": 40.7128,
    "lng": -74.0060
  }
}
```

### 7. Get Session Locations
**GET** `/timetracker/session/:sessionId/locations`

**Description:** Get all locations for a specific session

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `sessionId`: Time session ID

### 8. Get Locations by Date
**GET** `/timetracker/locations`

**Description:** Get locations for a specific date

**Headers:**
- `Authorization: Bearer <token>`

**Query Parameters:**
- `date`: Date in YYYY-MM-DD format (required)
- `project`: Project ID (optional)
- `page`: Page number (optional)
- `limit`: Items per page (optional)

---

### 9. Generate Monthly Report
**GET** `/timetracker/reports/monthly`

**Description:** Generate a monthly report containing an employee's daily work and break time details, as PDF (default) or Excel.

**Headers:**
- `Authorization: Bearer <token>` (COMPANY, ADMIN, SUPER_ADMIN, or EMPLOYEES)

**Query Parameters:**
- `month` (required): Month in `YYYY-MM` format
- `employee` (optional): Employee user ID. If omitted, uses the authenticated user
- `project` (optional): Project ID to filter sessions
- `template` (optional): `default`, `timesheet`, or `comprehensive` for PDF layout style (ignored when `format=excel`)
- `lang` (optional): `en` (default) or `de` — PDF only
- `format` (optional, Phase 5): `pdf` (default) or `excel`. Excel produces a two-sheet workbook (Summary + one row per session).

**Response:**
- `application/pdf` or `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, as a downloadable attachment.

**Example:**
```
GET /api/v1/timetracker/reports/monthly?month=2025-09&employee=68a4d83f2756fe079b9366b7&format=excel
```

---

### 10. Generate Attendance Report (synchronous, single employee)

**GET** `/timetracker/reports/attendance`

**Description:** Generate a present/absent-per-day report for one employee over a date range, as PDF or Excel (Phase 5). "Present" means only "has at least one clocked session that day" — there is no work-schedule or holiday-calendar data in this system, so every day in the range is returned, weekends included, without judging whether a day was expected to be worked.

**Headers:**
- `Authorization: Bearer <token>` (COMPANY, ADMIN, SUPER_ADMIN, or EMPLOYEES)

**Query Parameters:**
- `startDate`, `endDate` (required): `YYYY-MM-DD`, range capped at 366 days
- `employee` (required for everyone except EMPLOYEES, who are always scoped to themselves): Employee user ID. COMPANY may only request an employee belonging to their own company (`403` otherwise).
- `project` (optional): filter sessions to one project
- `format` (optional): `pdf` (default) or `excel`
- `lang` (optional): `en` (default) or `de` — PDF only

**Company-wide requests:** omitting `employee` is rejected with `400` for every role except EMPLOYEES — this endpoint is synchronous and deliberately kept small (one employee at a time). A company-wide report (every employee in a company) is only available through the async endpoints below.

**Example:**
```
GET /api/v1/timetracker/reports/attendance?startDate=2025-09-01&endDate=2025-09-30&employee=68a4d83f2756fe079b9366b7&format=excel
```

---

### 11. Request Attendance Report (async, Phase 5; opened to admins in Phase 8)

**POST** `/timetracker/reports/attendance/async`

**Description:** Starts generating an attendance report in the background. Returns immediately with a job id, and the requester gets a `reportReady` (or `reportFailed`) notification when it's done (this notification category is mandatory and can't be disabled via notification preferences). The finished file is uploaded and its URL is attached to the job.

**Headers:**
- `Authorization: Bearer <token>` (COMPANY, ADMIN, or SUPER_ADMIN)

**Scope depends on role and the optional `company` field:**
- **COMPANY** — always every employee of the requester's own company. Any `company` sent in the body is ignored, not trusted.
- **ADMIN / SUPER_ADMIN**, `company` given — every employee of that one company. The company is validated to exist (and be a COMPANY-role user) before the job is created; an unknown id is rejected with `404` immediately rather than silently producing an empty report later.
- **ADMIN / SUPER_ADMIN**, `company` omitted — every employee across every company (a true cross-company report). No cap on how many employees this can span.

**Body:**
```json
{
  "startDate": "2025-09-01",
  "endDate": "2025-09-30",
  "company": "optional-company-id (ADMIN/SUPER_ADMIN only)",
  "project": "optional-project-id",
  "format": "pdf",
  "lang": "en"
}
```

**Response:** `202 Accepted`
```json
{ "jobId": "...", "status": "pending" }
```

### 12. Get Report Job Status

**GET** `/timetracker/reports/jobs/:jobId`

**Description:** Polls a single report job's status. Scoped to the requesting user — a job belonging to someone else returns `404`, not `403`, so as not to confirm it exists.

**Headers:**
- `Authorization: Bearer <token>`

**Response:**
```json
{
  "jobId": "...",
  "type": "attendance",
  "format": "pdf",
  "status": "pending | processing | ready | failed",
  "fileUrl": "https://... (present once status is 'ready')",
  "errorMessage": "... (present once status is 'failed')",
  "startDate": "2025-09-01",
  "endDate": "2025-09-30",
  "company": "... (present only for an ADMIN/SUPER_ADMIN job scoped to one company)",
  "createdAt": "...",
  "updatedAt": "..."
}
```

### 13. List My Report Jobs (Phase 8)

**GET** `/timetracker/reports/jobs`

**Description:** Paginated list of the requesting user's own report jobs, newest first — backs a "my report requests" view. Tenant-isolated the same way job status is: only ever returns the caller's own jobs.

**Headers:**
- `Authorization: Bearer <token>`

**Query params:** `page` (default 1), `limit` (default 20, capped at 50)

**Response:**
```json
{
  "meta": { "page": 1, "limit": 20, "total": 2, "totalPages": 1 },
  "data": [
    {
      "jobId": "...",
      "type": "attendance",
      "format": "pdf",
      "status": "ready",
      "fileUrl": "https://...",
      "startDate": "2025-09-01",
      "endDate": "2025-09-30",
      "company": null,
      "createdAt": "...",
      "updatedAt": "..."
    }
  ]
}
```

---

## Project Management

### 1. Create Project
**POST** `/project`

**Description:** Create a new project

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: multipart/form-data`

**Request Body (Form Data):**
```
data: {
    "title": "Project Name",
    "description": "Project description",
    "startDate": "2024-01-15",
    "endDate": "2024-06-15",
    "budget": 50000,
    "projectTime": 1000000000000
}
images: [file] (optional)
```

### 2. Get All Projects
**GET** `/project`

**Description:** Get all projects with pagination

**Headers:**
- `Authorization: Bearer <token>`

**Query Parameters:**
- `page`: Page number (optional)
- `limit`: Items per page (optional)
- `searchTerm`: Search term (optional)

### 3. Get Single Project
**GET** `/project/:id`

**Description:** Get specific project by ID

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Project ID

### 4. Update Project
**PATCH** `/project/:id`

**Description:** Update project details

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: multipart/form-data`

**Parameters:**
- `id`: Project ID

**Request Body (Form Data):**
```
title: "Updated Project Name"
description: "Updated description"
budget: 60000
image: [file] (optional)
```

### 5. Delete Project
**DELETE** `/project/:id`

**Description:** Delete a project

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Project ID

---

## Leave Management

### 1. Create Leave Request
**POST** `/leavemanagement`

**Description:** Create a new leave request

**Headers:**
- `Authorization: Bearer <token>`

**Request Body:**
```json
{
  "type": "vacation",
  "startDate": "2024-02-01",
  "endDate": "2024-02-05",
  "reason": "Family vacation",
  "description": "Annual family trip"
}
```

### 2. Get All Leave Requests
**GET** `/leavemanagement`

**Description:** Get all leave requests

**Headers:**
- `Authorization: Bearer <token>`

**Query Parameters:**
- `page`: Page number (optional)
- `limit`: Items per page (optional)
- `status`: Leave status filter (optional)

### 3. Get Single Leave Request
**GET** `/leavemanagement/:id`

**Description:** Get specific leave request by ID

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Leave request ID

### 4. Update Leave Request
**PATCH** `/leavemanagement/:id`

**Description:** Update leave request (approve/reject)

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Leave request ID

**Request Body:**
```json
{
  "status": "approved",
  "adminComment": "Approved for vacation"
}
```

### 5. Delete Leave Request
**DELETE** `/leavemanagement/:id`

**Description:** Delete a leave request

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Leave request ID

---

## Leave Balance

### 1. Create Leave Balance
**POST** `/leavebalance`

**Description:** Create leave balance for a user

**Headers:**
- `Authorization: Bearer <token>`

**Request Body:**
```json
{
  "user": "user-id",
  "balances": [
    {
      "type": "vacation",
      "balance": 20
    },
    {
      "type": "sick",
      "balance": 10
    }
  ]
}
```

### 2. Get All Leave Balances
**GET** `/leavebalance`

**Description:** Get all leave balances

**Headers:**
- `Authorization: Bearer <token>`

### 3. Get Single Leave Balance
**GET** `/leavebalance/:id`

**Description:** Get specific leave balance by ID

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Leave balance ID

### 4. Update Leave Balance
**PATCH** `/leavebalance/:id`

**Description:** Update leave balance

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Leave balance ID

**Request Body:**
```json
{
  "balances": [
    {
      "type": "vacation",
      "balance": 18
    }
  ]
}
```

### 5. Delete Leave Balance
**DELETE** `/leavebalance/:id`

**Description:** Delete a leave balance record

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Leave balance ID

---

## Dashboard

### 1. Get System Admin General Stats
**GET** `/dashboard/general-stats`

**Description:** Get general statistics for system admin

**Headers:**
- `Authorization: Bearer <token>` (SUPER_ADMIN only)

### 2. Get Monthly Revenue from Stripe
**GET** `/dashboard/monthly-revenue-stripe`

**Description:** Get monthly revenue data from Stripe

**Headers:**
- `Authorization: Bearer <token>` (SUPER_ADMIN only)

### 3. Get Total Company Monthly Data
**GET** `/dashboard/total-company-monthly`

**Description:** Get total company data monthly

**Headers:**
- `Authorization: Bearer <token>` (SUPER_ADMIN only)

### 4. Get Total Employees Data Yearly
**GET** `/dashboard/total-employees-yearly`

**Description:** Get yearly employee data

**Headers:**
- `Authorization: Bearer <token>` (COMPANY only)

### 5. Get Total Project Yearly Data
**GET** `/dashboard/total-project-yearly`

**Description:** Get yearly project data

**Headers:**
- `Authorization: Bearer <token>` (COMPANY only)

### 6. Get Company General Stats
**GET** `/dashboard/company-general-stats`

**Description:** Get general statistics for company

**Headers:**
- `Authorization: Bearer <token>` (COMPANY only)

### 7. Get Time Analytics
**GET** `/dashboard/time-analytics/:userId`

**Description:** Get time analytics for specific user

**Headers:**
- `Authorization: Bearer <token>` (COMPANY only)

**Parameters:**
- `userId`: User ID

### 8. Get Employee Locations
**GET** `/dashboard/employee-locations/:userId`

**Description:** Get location data for specific employee

**Headers:**
- `Authorization: Bearer <token>` (COMPANY only)

**Parameters:**
- `userId`: User ID

---

## Subscriptions

### 1. Get Available Plans
**GET** `/subscriptions/plans`

**Description:** Get all available subscription plans (public endpoint)

**Query Parameters:**
- `isActive`: Filter by active status (optional)
- `planType`: Filter by plan type (optional)

### 2. Get Plan by ID
**GET** `/subscriptions/plans/:planId`

**Description:** Get specific plan details (public endpoint)

**Parameters:**
- `planId`: Plan ID

### 3. Check Trial Eligibility
**GET** `/subscriptions/trial-eligibility/:userId?`

**Description:** Check if user is eligible for trial

**Headers:**
- `Authorization: Bearer <token>` (COMPANY only)

**Parameters:**
- `userId`: User ID (optional)

### 4. Create Subscription
**POST** `/subscriptions/create`

**Description:** Create a new subscription

**Headers:**
- `Authorization: Bearer <token>` (COMPANY only)

**Request Body:**
```json
{
  "planId": "plan-id",
  "paymentMethodId": "payment-method-id",
  "billingCycle": "monthly"
}
```

### 5. Get Current Subscription
**GET** `/subscriptions/current`

**Description:** Get current user's subscription

**Headers:**
- `Authorization: Bearer <token>` (COMPANY only)

### 6. Cancel Subscription
**POST** `/subscriptions/cancel`

**Description:** Cancel current subscription

**Headers:**
- `Authorization: Bearer <token>` (COMPANY only)

### 7. Get Usage Data
**GET** `/subscriptions/usage`

**Description:** Get subscription usage data

**Headers:**
- `Authorization: Bearer <token>` (COMPANY only)

### 8. Get Usage Warnings
**GET** `/subscriptions/usage/warnings`

**Description:** Get usage warnings and limits

**Headers:**
- `Authorization: Bearer <token>` (COMPANY only)

---

## Public Content

### 1. Create Public Content
**POST** `/public`

**Description:** Create public content (privacy policy, terms, etc.)

**Headers:**
- `Authorization: Bearer <token>` (SUPER_ADMIN or ADMIN only)

**Request Body:**
```json
{
  "content": "Content text",
  "type": "privacy-policy"
}
```

### 2. Get Public Content
**GET** `/public/:type`

**Description:** Get public content by type (no authentication required)

**Parameters:**
- `type`: Content type (privacy-policy, terms-and-condition, contact, about)

### 3. Delete Public Content
**DELETE** `/public/:id`

**Description:** Delete public content

**Parameters:**
- `id`: Content ID

### 4. Create Contact
**POST** `/public/contact`

**Description:** Submit contact form (no authentication required)

**Request Body:**
```json
{
  "name": "John Doe",
  "email": "john@example.com",
  "phone": "+1234567890",
  "country": "USA",
  "message": "Contact message"
}
```

### 5. Create FAQ
**POST** `/public/faq`

**Description:** Create FAQ entry

**Headers:**
- `Authorization: Bearer <token>` (ADMIN or SUPER_ADMIN only)

**Request Body:**
```json
{
  "question": "How do I reset my password?",
  "answer": "Click on forgot password link..."
}
```

### 6. Update FAQ
**PATCH** `/public/faq/:id`

**Description:** Update FAQ entry

**Headers:**
- `Authorization: Bearer <token>` (ADMIN or SUPER_ADMIN only)

**Parameters:**
- `id`: FAQ ID

### 7. Get Single FAQ
**GET** `/public/faq/single/:id`

**Description:** Get specific FAQ by ID (no authentication required)

**Parameters:**
- `id`: FAQ ID

### 8. Get All FAQs
**GET** `/public/faq/all`

**Description:** Get all FAQs (no authentication required)

### 9. Delete FAQ
**DELETE** `/public/faq/:id`

**Description:** Delete FAQ entry

**Headers:**
- `Authorization: Bearer <token>` (SUPER_ADMIN or ADMIN only)

**Parameters:**
- `id`: FAQ ID

---

## Notifications

**Roles:** all authenticated roles (`employee`, `company`, `admin`, `super_admin`). Was `employee`/`admin` only until Phase 12 — `company` and `super_admin` got a silent `403` from every endpoint below despite Phase 7 (admin dashboard) and Phase 9 (company dashboard) both building full notification UIs against this API; undetected until Phase 12 because neither of those phases had a reachable real backend to test against, only mocked responses. Fixed to match the same `anyAuthenticatedRole` pattern already used by notification-preferences and the reportjob module.

### 1. Get Notifications
**GET** `/notifications`

**Description:** Get the current user's notifications, newest first.

**Headers:**
- `Authorization: Bearer <token>`

**Query Parameters:**
- `page`: Page number (optional)
- `limit`: Items per page (optional)

**Response `data.meta`:**
```json
{
  "page": 1,
  "limit": 20,
  "total": 42,
  "totalPages": 3,
  "unreadCount": 5
}
```
`unreadCount` (added Phase 12) is a true count across *all* of the user's notifications, not just the current page — the single source of truth for a badge, so it can't drift out of sync with the actual unread list the way independently summing one page's items would.

Each notification row in `data.data[]` also now carries `category` (added Phase 12 — one of `leave`/`project`/`payroll`/`overtime`/`attendance`/`subscription`/`account`/`report`, or absent for an ad-hoc send with no category) alongside the existing `_id`/`title`/`body`/`isRead`/`from`/`to`/`createdAt`/`updatedAt`. Previously only present transiently in the FCM push payload (Phase 11); persisting it on the row itself lets a client route a tap on a notification fetched from this list, not just one delivered live as a push. Absent on any notification created before this field existed.

### 2. Mark Notification as Read
**PATCH** `/notifications/:id`

**Description:** Mark specific notification as read (was previously implemented as `GET`, which mutated state on a read-only verb — fixed to `PATCH`)

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Notification ID

### 3. Mark All Notifications as Read
**PATCH** `/notifications/all`

**Description:** Mark all of the current user's notifications as read (was previously implemented as `GET`, and registered after `/:id` so it was shadowed and unreachable — fixed to `PATCH` and reordered ahead of `/:id`)

**Headers:**
- `Authorization: Bearer <token>`

### 4. Delete Notification
**Not implemented.** No `DELETE /notifications/:id` route exists in the current API — this section previously documented an endpoint that was never built. Left here as a known gap rather than silently removed.

---

## Device Tokens

Push-notification device registration (integration plan Phase 1). Superseded the old single-token `User.deviceToken` field — a user can now have any number of registered devices (phone + tablet + browser, etc.), each tracked as its own row. This is the frozen contract mobile (Phase 11) and both web dashboards (Phases 7/9, if web push is added) build against.

**Roles:** all authenticated roles (`employee`, `company`, `admin`, `super_admin`) may register/list/deregister their own devices.

### 1. Register Device
**POST** `/devices/register`

**Description:** Registers (or re-registers) a push token for the current user. Upserts by token: calling this again with the same token just refreshes `lastSeenAt`/`appVersion`. If the token was previously registered to a *different* user (a shared/kiosk device that changed hands), ownership is reassigned to the current user and the old owner stops receiving push on that device.

**Headers:**
- `Authorization: Bearer <token>`

**Body:**
```json
{
  "token": "string, required — the FCM/APNs registration token",
  "platform": "ios | android | web, optional",
  "appVersion": "string, optional"
}
```

**Response:** the created/updated device row (`_id`, `user`, `token`, `platform`, `appVersion`, `lastSeenAt`, timestamps).

### 2. List My Devices
**GET** `/devices`

**Description:** Lists every device currently registered to the authenticated user, most recently seen first.

**Headers:**
- `Authorization: Bearer <token>`

### 3. Deregister Device
**DELETE** `/devices/:token`

**Description:** Removes a device token — call on logout so a signed-out device stops receiving push for that user. Scoped to the requesting user: attempting to deregister a token owned by someone else returns `404 Not Found` (never a `403`, so as not to confirm whether the token exists at all for another account).

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `token`: the device token to remove (path segment)

---

## Notification Preferences

Per-user opt-in/out for notification categories, a global push kill switch, preferred language, and digest mode (integration plan Phases 4 and 6). Every notification trigger in the system checks these before creating an in-app row or sending push — see the category table below for which triggers belong to which category.

**Roles:** all authenticated roles.

**Default (no preference record yet):** every category `true`, `pushEnabled: true`, `digestMode: "realtime"`, `language: "en"` — a user who has never touched these settings, including every account that existed before this feature shipped, gets everything, not nothing.

### 1. Get My Preferences
**GET** `/notification-preferences`

**Headers:**
- `Authorization: Bearer <token>`

**Response:**
```json
{
  "pushEnabled": true,
  "categories": {
    "leave": true,
    "project": true,
    "payroll": true,
    "overtime": true,
    "attendance": true,
    "subscription": true
  },
  "digestMode": "realtime",
  "language": "en"
}
```

### 2. Update My Preferences
**PATCH** `/notification-preferences`

**Description:** Partial update — send only the fields you want to change. `categories` merges field-by-field (an omitted category is left as-is, not reset). `language` writes through to the user's account (also used for PDF report generation, per the existing `lang` report param).

**Headers:**
- `Authorization: Bearer <token>`

**Body (all fields optional):**
```json
{
  "pushEnabled": false,
  "categories": { "leave": false },
  "digestMode": "daily",
  "language": "de"
}
```

**Notes:**
- `account` and `report` are **not** valid category keys and are rejected (`400`) if sent — account-lifecycle notifications (new-employee welcome/confirmation) and report-job outcome notifications (`reportReady`/`reportFailed`) are mandatory and can't be disabled.
- `language` accepts only `"en"` or `"de"`; anything else is rejected (`400`).
- `digestMode` (Phase 6): `"realtime"` (default) pushes each notification individually as it happens. `"daily"` still creates the in-app row/badge update immediately, but withholds the individual push — instead, a once-daily summary push ("You have N new notifications") is sent covering everything unread from the last 24 hours, at a fixed time (default 07:00 UTC, not personalized per-user timezone — see `DIGEST_SEND_TIME`). Mandatory-category notifications (account, report) are never batched, even in daily mode — you're still pushed immediately for those.

### Category → trigger reference

| Category | Triggers |
|---|---|
| `leave` | Leave request submitted / approved / rejected, leave balance low/exhausted |
| `project` | Employee added to / removed from a project |
| `payroll` | New payroll record created |
| `overtime` | Daily overtime threshold crossed (employee and company alerts) |
| `attendance` | Forgot-to-clock-out reminder |
| `subscription` | Payment failure alert, trial-ending reminder (company/admin only) |
| *(mandatory, no toggle)* | New employee onboarded; report job ready/failed; daily digest summary |

---

## Gallery

### 1. Upload Image
**POST** `/gallery`

**Description:** Upload image to gallery

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: multipart/form-data`

**Request Body (Form Data):**
```
image: [file]
title: "Image title"
description: "Image description"
```

### 2. Get All Images
**GET** `/gallery`

**Description:** Get all gallery images

**Headers:**
- `Authorization: Bearer <token>`

**Query Parameters:**
- `page`: Page number (optional)
- `limit`: Items per page (optional)

### 3. Get Single Image
**GET** `/gallery/:id`

**Description:** Get specific image by ID

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Image ID

### 4. Update Image
**PATCH** `/gallery/:id`

**Description:** Update image details

**Headers:**
- `Authorization: Bearer <token>`
- `Content-Type: multipart/form-data`

**Parameters:**
- `id`: Image ID

### 5. Delete Image
**DELETE** `/gallery/:id`

**Description:** Delete image from gallery

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Image ID

---

## Notes

### 1. Create Note
**POST** `/note`

**Description:** Create a new note

**Headers:**
- `Authorization: Bearer <token>`

**Request Body:**
```json
{
  "title": "Note title",
  "content": "Note content",
  "category": "work",
  "tags": ["important", "project"]
}
```

### 2. Get All Notes
**GET** `/note`

**Description:** Get all user notes

**Headers:**
- `Authorization: Bearer <token>`

**Query Parameters:**
- `page`: Page number (optional)
- `limit`: Items per page (optional)
- `category`: Filter by category (optional)
- `search`: Search term (optional)

### 3. Get Single Note
**GET** `/note/:id`

**Description:** Get specific note by ID

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Note ID

### 4. Update Note
**PATCH** `/note/:id`

**Description:** Update note content

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Note ID

**Request Body:**
```json
{
  "title": "Updated title",
  "content": "Updated content",
  "tags": ["updated", "important"]
}
```

### 5. Delete Note
**DELETE** `/note/:id`

**Description:** Delete a note

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Note ID

---

## Payroll

**Note (Phase 5 decision):** payroll documents are uploaded by the company as files (see `files` below) — there is no server-side payslip/PDF generator, and none is planned. If you're looking for one, this is by design, not a gap: unlike the timetracker reports above, payroll records here are always company-prepared documents, not computed from `TimeSession` data.

### 1. Create Payroll
**POST** `/payrole`

**Description:** Create payroll record

**Headers:**
- `Authorization: Bearer <token>`

**Request Body:**
```json
{
  "employee": "employee-id",
  "period": "2024-01",
  "basicSalary": 5000,
  "overtime": 500,
  "deductions": 200,
  "bonus": 300
}
```

### 2. Get All Payrolls
**GET** `/payrole`

**Description:** Get all payroll records

**Headers:**
- `Authorization: Bearer <token>`

**Query Parameters:**
- `page`: Page number (optional)
- `limit`: Items per page (optional)
- `period`: Filter by period (optional)
- `employee`: Filter by employee (optional)

### 3. Get Single Payroll
**GET** `/payrole/:id`

**Description:** Get specific payroll by ID

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Payroll ID

### 4. Update Payroll
**PATCH** `/payrole/:id`

**Description:** Update payroll record

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Payroll ID

### 5. Delete Payroll
**DELETE** `/payrole/:id`

**Description:** Delete payroll record

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Payroll ID

---

## Packages

### 1. Create Package
**POST** `/package`

**Description:** Create subscription package

**Headers:**
- `Authorization: Bearer <token>`

**Request Body:**
```json
{
  "title": "Premium Package",
  "price": 99.99,
  "features": [
    "Unlimited projects",
    "Advanced analytics",
    "Priority support"
  ],
  "isActive": true
}
```

### 2. Get All Packages
**GET** `/package`

**Description:** Get all packages

**Headers:**
- `Authorization: Bearer <token>`

**Query Parameters:**
- `page`: Page number (optional)
- `limit`: Items per page (optional)
- `isActive`: Filter by active status (optional)

### 3. Get Single Package
**GET** `/package/:id`

**Description:** Get specific package by ID

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Package ID

### 4. Update Package
**PATCH** `/package/:id`

**Description:** Update package details

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Package ID

**Request Body:**
```json
{
  "title": "Updated Premium Package",
  "price": 109.99,
  "features": [
    "Unlimited projects",
    "Advanced analytics",
    "Priority support",
    "Custom integrations"
  ]
}
```

### 5. Delete Package
**DELETE** `/package/:id`

**Description:** Delete a package

**Headers:**
- `Authorization: Bearer <token>`

**Parameters:**
- `id`: Package ID

---

## Employee Access Requests

People without an account (mobile app) ask a company to create an employee account for them. The company is identified by **the email it uses to sign in to the company dashboard**. The requester confirms their own email with a 6-digit code first; only then does the request reach the company, which can approve (creates the account exactly like `POST /auth/signup`), reject, or reject and block the email.

**Rules**
- One open request per email across all companies. A rejected, expired or cancelled request doesn't count, so the person can request again.
- A block applies to one company only: the email can't request that company again but can still request others. Companies can unblock.
- Pending requests expire after 30 days. Unverified drafts are deleted after 24 hours, or replaced when the same email submits again.
- If an account with the email is created another way (e.g. "Add Employee"), any pending request for it is closed (`cancelled`, `closedReason: "accountCreated"`).
- Approving does not send an extra email: the new employee gets the usual login-details email and verifies with an OTP on first login.

**Statuses:** `unverified` → `pending` → `processing` (during approval) → `approved`, or `rejected` / `cancelled` / `expired`.

Errors carry an `errorCode` for clients to translate:

| errorCode | HTTP | Meaning |
|---|---|---|
| `ACCESS_REQUEST_COMPANY_NOT_FOUND` | 404 | No (non-deleted) company signs in with that email |
| `ACCESS_REQUEST_ACCOUNT_EXISTS` | 409 | The requester's email already has an account; log in instead |
| `ACCESS_REQUEST_BLOCKED` | 403 | That company blocked this email |
| `ACCESS_REQUEST_ALREADY_PENDING` | 409 | This email already has a pending request |
| `ACCESS_REQUEST_IN_PROGRESS` | 409 | A concurrent submission for this email won the race |
| `ACCESS_REQUEST_NOT_AWAITING_VERIFICATION` | 404 | No unverified request for this email (submit again) |
| `ACCESS_REQUEST_OTP_INVALID` | 400 | Wrong code |
| `ACCESS_REQUEST_OTP_EXPIRED` | 400 | Code older than 10 minutes |
| `ACCESS_REQUEST_OTP_TOO_MANY_ATTEMPTS` | 429 | 5 wrong attempts; request a new code |
| `ACCESS_REQUEST_RESEND_COOLDOWN` | 429 | Less than 60 s since the last code |
| `ACCESS_REQUEST_TOO_MANY_REQUESTS` | 429 | Over 5 submissions or 5 resends per email per hour |
| `ACCESS_REQUEST_NOT_FOUND` | 404 | Request doesn't exist or belongs to another company |
| `ACCESS_REQUEST_NOT_PENDING` | 409 | Request was already decided (or is being approved) |
| `ACCESS_REQUEST_BLOCK_NOT_FOUND` | 404 | Block doesn't exist or belongs to another company |

### Public (no authentication)

#### 1. Submit Request
**POST** `/access-requests` — rate limited to 20 per hour per IP.

```json
{
  "companyEmail": "owner@acme.com",
  "name": "Jane Doe",
  "email": "jane@example.com",
  "phone": "+49 151 1234567",
  "designation": "Driver",
  "message": "I start on Monday"
}
```
`designation` (≤100) and `message` (≤500) are optional. Emails a verification code to `email`.

**Response (201):**
```json
{ "success": true, "data": { "email": "jane@example.com", "companyName": "Acme", "otpExpiresInSeconds": 600 } }
```

#### 2. Verify Email
**POST** `/access-requests/verify` — 30 per 15 minutes per IP.
```json
{ "email": "jane@example.com", "otp": "123456" }
```
**Response (200):** `{ "data": { "status": "pending", "companyName": "Acme" } }`. The company receives an `accessRequestReceived` notification.

#### 3. Resend Code
**POST** `/access-requests/resend-otp` — 10 per hour per IP.
```json
{ "email": "jane@example.com" }
```

### Company (requires `COMPANY` role)

#### 4. List Requests
**GET** `/access-requests?status=pending&page=1&limit=20`

`status`: `pending` (default; includes `processing`), `history` (approved, rejected, cancelled, expired), or a comma-separated list of statuses. `limit` max 100. Sorted newest first; `decidedBy` and `createdUser` are populated.

#### 5. Pending Count
**GET** `/access-requests/pending-count` → `{ "data": { "count": 3 } }`

#### 6. Approve
**POST** `/access-requests/:id/approve`
```json
{ "password": "Secret123", "name": "Jane Doe", "phone": "+49 151 1234567", "designation": "Driver", "address": "Berlin" }
```
Only `password` (≥6) is required; other fields override what the requester entered. Creates the employee under this company. **Response:** `{ "data": { "requestId": "...", "employeeId": "..." } }`

#### 7. Reject (optionally block)
**POST** `/access-requests/:id/reject`
```json
{ "reason": "Optional, emailed to the requester", "block": true }
```
The rejection email never mentions a block.

#### 8. Block an Email
**POST** `/access-requests/blocks`
```json
{ "email": "spammer@example.com", "reason": "optional" }
```
Idempotent. Also rejects any pending request from that email to this company.

#### 9. List Blocked Emails
**GET** `/access-requests/blocks?page=1&limit=20`

#### 10. Unblock
**DELETE** `/access-requests/blocks/:id`

---

## Rate Limiting

The API implements rate limiting to prevent abuse:
- **General endpoints**: 100 requests per 15 minutes
- **Authentication endpoints**: 5 requests per 15 minutes
- **File upload endpoints**: 10 requests per 15 minutes

Per-IP limits only see real client addresses when `TRUST_PROXY` is set to the number of reverse proxies in front of the API (`1` behind Caddy). Without it every request appears to come from the proxy and all clients share one limit.

## File Upload Guidelines

### Supported File Types
- **Images**: JPG, JPEG, PNG, GIF, WebP
- **Documents**: PDF, DOC, DOCX
- **Maximum file size**: 10MB

### Upload Response Format
```json
{
  "statusCode": 200,
  "success": true,
  "message": "File uploaded successfully",
  "data": {
    "url": "https://cloudinary.com/image-url",
    "publicId": "file-public-id",
    "format": "jpg",
    "size": 1024000
  }
}
```

## WebSocket Events

The API supports real-time communication through WebSocket connections:

### Connection
```javascript
const socket = io('http://localhost:3000', {
  auth: {
    token: 'your-jwt-token'
  }
});
```

### Events
- `timer_started`: When a user starts a timer
- `timer_paused`: When a user pauses a timer
- `timer_stopped`: When a user stops a timer
- `notification_received`: When a new notification is received
- `leave_request_updated`: When leave request status changes

## Environment Variables

Required environment variables for the API:

```env
# Server Configuration
PORT=3000
NODE_ENV=development

# Database
MONGODB_URI=mongodb://localhost:27017/timetracker

# JWT
JWT_SECRET=your-jwt-secret
JWT_EXPIRES_IN=7d
JWT_REFRESH_SECRET=your-refresh-secret
JWT_REFRESH_EXPIRES_IN=30d

# Cloudinary (for file uploads)
CLOUDINARY_CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=your-api-key
CLOUDINARY_API_SECRET=your-api-secret

# Email Configuration
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password

# Stripe (for payments)
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...

# Redis (for caching and sessions)
REDIS_URL=redis://localhost:6379
```

## Testing

The API can be tested using tools like:
- **Postman**: Import the collection from `/docs/postman-collection.json`
- **cURL**: Use command line examples provided in each endpoint
- **Frontend Integration**: Use the provided JavaScript examples

## Support

For API support and questions:
- **Email**: support@timetracker.com
- **Documentation**: Available at `/api-docs` when server is running
- **GitHub Issues**: Report bugs and feature requests

---

*Last updated: January 2024*
*API Version: 1.0.0*