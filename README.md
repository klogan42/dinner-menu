# Dinner Table

A weekly meal planning app for browsing recipes, planning dinners for the week, and generating shopping lists.

## Tech Stack

- **Framework:** Next.js 16, React 19, TypeScript
- **Database:** MongoDB (Mongoose)
- **Styling:** Tailwind CSS, shadcn/ui
- **Data Fetching:** TanStack Query
- **Sign-in:** Auth.js (Google, or email and password); the iPhone app can start with only a name

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v22.12+)
- A MongoDB database (e.g. [MongoDB Atlas](https://www.mongodb.com/atlas))

### Setup

```bash
cd client
cp .env.example .env.local   # then fill in the values described there
npm install
npm run dev
```

Runs on `http://localhost:3000`.

### Checks

```bash
npm run lint
npm run test:run
npm run build        # also type-checks
```

GitHub Actions runs the same checks on every pull request and on `main`.

## iPhone app

A SwiftUI companion app lives in [`ios/`](ios/README.md).

## Features

- Browse and search recipes, or import one from a web link
- Create, edit, and delete recipes
- Favorite recipes
- Plan meals for each day of the week
- Randomize the week, favoring favorites and skipping recent meals and locked days
- Undo clears, randomizing and deletes
- Shopping list from planned meals, added up and grouped by aisle, with your own items; ticks work offline
- Share one plan with your household through an invite link
- Track meal history by date
- Scale a recipe's ingredients by servings
- Keep a list of restaurants and log visits
- View saved plans and recipes offline

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/recipes` | List all recipes |
| POST | `/api/recipes` | Create a recipe |
| GET | `/api/recipes/{id}` | Get a recipe |
| PUT | `/api/recipes/{id}` | Update a recipe |
| DELETE | `/api/recipes/{id}` | Delete a recipe |
| PATCH | `/api/recipes/{id}/favorite` | Toggle favorite |
| POST | `/api/recipes/{id}/restore` | Undo a delete, given what it returned |
| POST | `/api/recipes/seed` | Add starter recipes to an empty account |
| GET | `/api/recipes/cooked` | Dates each recipe was cooked |
| GET | `/api/recipes/{id}/history` | Dates one recipe was cooked |
| GET, POST | `/api/restaurants` | List or create restaurants |
| GET, PUT, DELETE | `/api/restaurants/{id}` | Get, update or delete a restaurant |
| PATCH | `/api/restaurants/{id}/favorite` | Toggle favorite |
| POST | `/api/restaurants/{id}/restore` | Undo a delete, given what it returned |
| GET | `/api/restaurants/visits` | Dates each restaurant was visited |
| GET | `/api/mealhistory` | Get meal history |
| PUT | `/api/mealhistory` | Set or clear meals for one or more dates |
| GET, PATCH | `/api/shopping-list` | Ticked and typed-in shopping items |
| GET, PATCH, DELETE | `/api/account` | Get, rename or delete the account |
| POST | `/api/auth/register` | Create an email and password account |
| POST | `/api/recipes/import` | Read a recipe from a web page, or from its `html` if sent, without saving it |
| POST | `/api/recipes/scan` | Read a recipe from photos with Claude, for the iOS app, without saving it |
| POST | `/api/ingredients/parse` | Split lines like "2 cups rice" into amount, unit and name |
| GET | `/api/household` | Who shares your plan |
| POST | `/api/household/invite`, `/api/household/join` | Create or accept an invite |
| DELETE | `/api/household/members/{id}` | Leave a plan, or remove someone from yours |
| GET | `/api/plan?from=2026-03-01&days=7` | Meals and shopping list in one call, for the iOS app |
| POST | `/api/app/start` | Start a plan in the iOS app with only a name |
| POST, DELETE | `/api/app/token` | Sign the iOS app in or out |
| GET | `/api/planner/current-week?userId=…&tz=America/Chicago` | This week's plan for scripts |

Endpoints take the browser session, or the iOS app's `Authorization: Bearer` token. The exceptions
are `register`, `app/start`, `app/token`, and `current-week`, which needs an `x-api-key` header matching
`API_SECRET_KEY`. Pass `tz` so "this week" follows your time zone rather than the server's.

### Reading photos with Claude

`/api/recipes/scan` needs `ANTHROPIC_API_KEY`, and answers 503 without it. It allows 20 scans a day for each
person, 40 for each network address, and 500 a month in all; the numbers are at the top of its `route.ts`.
Set a monthly spend limit in the Claude Console as well. Claude Opus 5.6 needs an organization with 30-day data
retention, which the app's notice and the privacy page mention, so update both if you change the model.

### Shared plans

Recipes, meals, restaurants and shopping lists store a plan id in their `userId` field. It's the
account's own id, or the id of whoever invited them. Use `requirePlanId()` for that data and
`requireUserId()` for the account itself.
