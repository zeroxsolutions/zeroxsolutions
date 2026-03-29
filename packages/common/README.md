# @zeroxsolutions/common

Shared utilities for Firebase authentication, standardized response schemas, and routing helpers.

## Installation

```bash
pnpm add @zeroxsolutions/common
```

## Modules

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
  BaseCode,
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
