# @zeroxsolutions/common

Shared utilities for Hono-based HTTP services with Firebase authentication, standardized response schemas, and routing helpers.

## Installation

```bash
pnpm add @zeroxsolutions/common
```

## Modules

### `@zeroxsolutions/common/hono/gateway/firebase-admin`

Firebase token verification middleware for Hono. Extracts and verifies `Authorization: Bearer <token>` headers, sets decoded user in context.

```ts
import { user } from '@zeroxsolutions/common/hono/gateway/firebase-admin';

app.use('*', user());
```

**Environment bindings:** `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`

### `@zeroxsolutions/common/hono/gateway`

Authorization guard middleware. Returns 401 if no authenticated user is set in context.

```ts
import { guard } from '@zeroxsolutions/common/hono/gateway';

app.use('/protected/*', guard);
```

Typical pattern: apply `user()` globally, then `guard` on protected routes.

### `@zeroxsolutions/common/firebase-admin`

Singleton Firebase Admin SDK initialization.

```ts
import { getFirebaseApp } from '@zeroxsolutions/common/firebase-admin';

const app = getFirebaseApp({
  projectId: '...',
  clientEmail: '...',
  privateKey: '...',
});
```

### `@zeroxsolutions/common/responses`

Standardized API response schemas built with Zod.

```ts
import {
  singleResponseSchema,
  paginatedResponseSchema,
  errorResponseSchema,
  BASE_CODES,
} from '@zeroxsolutions/common/responses';

// Single item: { data: T }
const schema = singleResponseSchema(itemSchema);

// Paginated: { data: T[], count: number }
const pageSchema = paginatedResponseSchema(itemSchema);

// Error: { error: string, code: string }
// Codes: UNAUTHORIZED, FORBIDDEN, NOT_FOUND, INTERNAL_SERVER_ERROR
```

### `@zeroxsolutions/common/utils`

Routing and type-safety utilities.

```ts
import { isMatch, createStaticRoute, createDynamicRoute, toSafeEnum } from '@zeroxsolutions/common/utils';

// Pattern matching
isMatch('/users/:id', '/users/123'); // true

// Type-safe routes
const usersRoute = createStaticRoute('/users', () => '/users');
const userRoute = createDynamicRoute<{ id: string }>('/users/:id', ({ id }) => `/users/${id}`);

// Safe enum conversion
toSafeEnum('ACTIVE', ['ACTIVE', 'INACTIVE'] as const); // 'ACTIVE'
toSafeEnum('UNKNOWN', ['ACTIVE', 'INACTIVE'] as const); // undefined
```

## Building

```bash
nx build common
```

## Testing

```bash
nx test common
```
