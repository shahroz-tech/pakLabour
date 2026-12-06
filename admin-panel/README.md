# Pak-Labour Admin Dashboard (`admin-panel`)

Next.js App Router administration console for the Pak-Labour construction labour marketplace.

## Stack

- Next.js 15 (App Router), React 19, strict TypeScript
- Tailwind CSS + Radix UI primitives (shadcn/ui pattern) + Lucide Icons
- TanStack Query v5 for server state + Zustand for lightweight auth/UI state
- React Hook Form + Zod validation
- Vitest + React Testing Library

## Local Development

1. Ensure the shared backend (`../backend`) is running on `http://localhost:4000`.
2. Set `NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1` and `NEXT_PUBLIC_SOCKET_URL=http://localhost:4000`.
3. Install and run:
   ```bash
   npm install
   npm run dev
   ```

## Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
