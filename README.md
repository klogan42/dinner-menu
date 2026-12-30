# Dinner Table

A weekly meal planning app for browsing recipes, planning dinners for the week, and generating shopping lists.

## Tech Stack

- **Framework:** Next.js 16, React 19, TypeScript
- **Database:** MongoDB (Mongoose)
- **Styling:** Tailwind CSS, shadcn/ui
- **Data Fetching:** TanStack Query
- **Sign-in:** Auth.js (Google, or email and password)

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

## Features

- Browse and search recipes
- Create, edit, and delete recipes
- Favorite recipes
- Plan meals for each day of the week
- Randomize the week, favoring favorites and skipping recent meals and locked days
- Undo clears, randomizing and deletes
- Shopping list from planned meals, added up and grouped by aisle, with your own items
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
| PATCH, DELETE | `/api/account` | Rename or delete the account |
| POST | `/api/auth/register` | Create an email and password account |
| GET | `/api/planner/current-week?userId=…&tz=America/Chicago` | This week's plan for scripts |

All endpoints use the signed-in session except `register`, and `current-week`, which needs an
`x-api-key` header matching `API_SECRET_KEY`. Pass `tz` so "this week" follows your time zone
rather than the server's.
