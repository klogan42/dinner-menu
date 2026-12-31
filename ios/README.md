# Dinner Table for iPhone

A companion to the website: tonight's dinner, the week ahead, the shopping list, a Home and Lock Screen
widget, Siri shortcuts, and recipes you can edit or add by hand, from a photo, from a link, or from
Safari's share sheet. Tags, deleting recipes, household and account settings are on the website.

## Run it

1. Start the web app: `npm run dev` in `client/`.
2. Open `DinnerTable.xcodeproj` in Xcode 16 or later, choose a simulator, and press Run.

Debug builds talk to `http://localhost:3000`, and Release builds to `https://dinnertable.space`. Change
either in `Config/`.

To run on your own iPhone, choose the **DinnerTable iPhone** scheme, which uses the live site, since
`localhost` on the phone isn't your Mac. Pick your team for each target under Signing & Capabilities, or
put `DEVELOPMENT_TEAM = <your team id>` in `Config/Local.xcconfig`.

## Layout

- `App/`: the app and Siri shortcuts
- `Widget/`: the Tonight widget
- `Share/`: "Dinner Table" in the share sheet
- `Shared/`: models, API client and storage, compiled into all three

New users only enter a name. `POST /api/app/start` creates an account with no email or password and
returns a token that never expires, and `PlanBackup` keeps a copy in iCloud Keychain so the plan can be
opened on their next iPhone. These accounts can't use the website, so Settings lets them delete the plan.

"I already have an account" opens the website's `/app/connect` page and swaps a one-time code for a token kept in the
keychain (see `client/src/lib/app-tokens.ts`). The last plan and any unsent shopping changes live in the
app group, so the widget and offline use work.

`RecipeScan` reads photos with the Vision framework on the phone, so they're never uploaded, then sorts the
lines into a recipe by layout and wording. For links, the server opens the page first. If a site turns it
away, `PageReader` opens the page on the phone and sends the server only the recipe data it holds. Safari's
share sheet does the same with `Share/SharedPage.js`.
