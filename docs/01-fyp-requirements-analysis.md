# Pak-Labour — FYP Requirements Analysis & Gap Audit

## 1. Repository Inspection Summary

Inspection of the project workspace (`e:\New folder`) revealed:

- **Existing artifacts:** `PakLabourFinalDoc(2021 to 2025).pdf` (128-page BSSE Final Year Project Deliverable Guide, University of Gujrat, Department of Software Engineering, Session 2021–2025, Advisor: Dr. Reema Chaudhary, Authors: Muhammad Awais, Awais Khalid, M. Shahroz Shahzad).
- **Existing codebases:** None. Neither `backend/`, `admin-panel/`, `mobile-app/`, `nlp-service/`, nor a PostgreSQL/Prisma database schema existed prior to Phase 1.
- **Implication:** All shared backend modules, database schema/migrations, Python FastAPI NLP integration, and the Next.js Admin Dashboard must be architected and implemented cleanly from scratch in `pak-labour/`, sharing a single PostgreSQL + PostGIS database.

---

## 2. Technology Stack Alignment (FYP Document vs. Target Production Architecture)

| Layer | Original FYP Document | Target Production Architecture (Mandated) |
| :--- | :--- | :--- |
| **Customer & Worker Client** | React.js web interface | **Flutter** mobile application (Android & iOS) |
| **Admin Dashboard** | Mentioned in Phase II scope (p. 29) | **Next.js (App Router, strict TypeScript)**, Tailwind CSS, shadcn/ui, Radix UI, TanStack Query, React Hook Form + Zod, Recharts |
| **Backend API** | Express.js / Node.js | **Node.js + Express.js + TypeScript**, JWT + Refresh Rotation, RBAC, Swagger/OpenAPI, Socket.IO |
| **Database** | MongoDB | **PostgreSQL + Prisma ORM + PostGIS** (single shared database; zero duplicate admin DB) |
| **Caching & Queues** | Not specified | **Redis + BullMQ** |
| **NLP & Sentiment** | "NLP Review Base Rank" (Sec 3.5.5, 6.1.1.15) | **Python FastAPI** NLP & sentiment-analysis service + explainable rule-based recommendation scoring |

---

## 3. Original FYP Requirements Extracted

From Chapters 1, 2, 3, 4, 5, and 6 of `PakLabourFinalDoc(2021 to 2025).pdf`:

### 3.1 Core Marketplace Functional Requirements (`Table 2.1.6`, `Table 2.1.7`, `Table 6.1.1`)
1. **User Registration & Authentication (`UC_Registration_Login`)**: Customers and Workers register/login using name, email, phone number, password, OTP verification (`UI-3`), and password reset.
2. **Profile Management (`UC_Manage_Profile`)**:
   - **Worker Profile:** Skills, experience, certifications/portfolio documents (`portfolio_doc`), past work photos, availability status, accumulated rating & reviews.
   - **Customer Profile:** Personal details, address, posted job history.
3. **Job Posting & Management (`UC_Post_Job`)**: Customers post construction jobs with title, description, category, search tags, location (with geo-coordinates), estimated budget/price, timeline (start/end dates), and work photo attachments; customers can edit/delete posted jobs (`UI-9`).
4. **Job Browsing, Search & Geo-Location Matching (`UC_Browse_Jobs`, `UC_Geolocation_Matching`)**: Workers browse and filter jobs by keyword, category, skill, urgency, price range, and geographic proximity.
5. **Competitive Bidding System (`UC_Bid_On_Job`, `UC_Review_Bids`)**: Workers submit bids (proposed price, estimated duration in days, cover message, past-work attachment), edit or withdraw bids (`UI-10`, `Table 5.2.2.4`). Customers review bids, compare worker profiles, and accept a bid (`UC_Accept_Bid`) or hire directly (`UI-11`).
6. **Real-Time Chat (`UC_RealTime_Chat`)**: Direct messaging between customer and worker per job with read/unread message tracking (`TC_35`–`TC_38`).
7. **Notifications (`UC_Job_Notifications`)**: Real-time alerts for matching job postings, new bids, bid approval, chat messages, and payment confirmations.
8. **Job Progress Tracking & Completion (`UC_Job_Tracking_Dashboard`, `UC_Job_Approval_Completion`)**: Track active/in-progress jobs; customer approves completion and closes the job.
9. **Ratings, Reviews & NLP Sentiment Ranking (`UC_Rating_Review`)**: Customers submit star ratings and textual comments after completion (`UI-17`). An NLP service analyzes positive/negative review comments (`Fig 3.5.5`, `6.1.1.15`) to compute sentiment and support worker credibility ranking.
10. **Worker Recommendation (`UC_Labor_Recommendations`, Phase II/III)**: Suggests suitable workers based on skills, location, ratings, and previous job performance.
11. **Payments (`UC_Payment`, Phase III)**: Supports online and cash payment tracking (`Table 5.2.2.4` `TC_42`–`TC_44`), confirmation, and receipts.
12. **Original Admin Scope (`Fig 2.2.8`, `Fig 2.2.9`, p. 29)**: High-level `System` / `Admin` actor covering `Manage user` and `Platform activity` monitoring ("Administrators monitor platform activity, manage user accounts, and ensure the system's smooth operation by addressing issues and maintaining user integrity").

---

## 4. Separation: Original FYP vs. Proposed Enterprise Admin Capabilities

| Category | Original FYP Scope | Proposed Additional Admin & Platform Capabilities |
| :--- | :--- | :--- |
| **Auth & Access** | Basic login & single `Admin` actor | Dedicated admin authentication, JWT + refresh token rotation, session history, failed login tracking, optional TOTP MFA, 7 default roles + custom RBAC permissions |
| **Dashboard & BI** | Basic job tracking dashboard | 16-KPI executive overview, interactive Recharts trends, date-range & region filters, CSV/XLSX/PDF exports, scheduled reports |
| **User / Worker / Customer Ops** | User registration & profile view/edit | Dedicated User, Worker, and Customer management modules; 6-stage CNIC/skill/document verification workflow; suspension/restriction with mandatory reasons & unified activity timelines |
| **Marketplace Moderation** | Post job, place/accept bid | Job moderation & restore, dynamic Categories & Skills CRUD + CSV import, Bid monitoring with audited exceptional intervention, Project & Contract lifecycle monitoring (overdue & dispute flags) |
| **Finance** | Basic online/cash payment confirmation | Payment dashboard separating GMV from platform fee/revenue, idempotent payment operations, webhook signature verification, cash payment recording, refund workflows, immutable financial audit records |
| **Trust, Safety & Support** | Rating/review submission | Review moderation (without silent alteration), Reports & Complaints center, structured Dispute investigation workflow, Support Ticket system with SLA tracking |
| **NLP & Intelligence** | Comment-based NLP ranking & worker suggestions | Dedicated FastAPI NLP Sentiment dashboard (confidence, model version, failures, reprocessing), transparent rule-based Recommendation explainability (no black-box claims), privacy-safe Geographic Analytics |
| **Comms & Governance** | Job/bid/chat notifications | Queued bulk notifications & templates (BullMQ), CMS (FAQ, Help, Terms, Privacy, Guidelines, Announcements), Feature Flags, Maintenance Mode, Immutable Audit Logs, Security Monitoring, System Health & Integrations status |
