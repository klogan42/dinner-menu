# Dinner Table for iPhone

Everything the website does: planning the week, recipes, restaurants, the shopping list, sharing a plan and
account settings. It adds a Home and Lock Screen widget, Siri shortcuts, and recipes from a photo or from
Safari's share sheet.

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

`MealPicking` and `Amounts` choose meals and scale ingredients on the phone. They follow `randomize.ts` and
`amounts.ts` in `client/src/lib/`, so change both together. `PlanChanges` holds the ways to change the plan, and
`UndoBanner` offers to take back the ones that replace or clear meals, and deletes.

Joining a plan means pasting the invite link in Settings. Tapping the link opens the website.

New users only enter a name. `POST /api/app/start` creates an account with no email or password and
returns a token that never expires, and `PlanBackup` keeps a copy in iCloud Keychain so the plan can be
opened on their next iPhone. These accounts can't use the website.

"I already have an account" opens the website's `/app/connect` page and swaps a one-time code for a token kept in the
keychain (see `client/src/lib/app-tokens.ts`). The last plan and any unsent shopping changes live in the
app group, so the widget and offline use work.

`RecipeScan` fills in the form from photos. `PhotoPage` turns them upright and finds the text with the Vision
framework, and `RecipeScan` sorts the lines into a recipe by layout and wording. Handwriting needs more than that, so
if it can, an AI model reads the photo itself:

- On iOS 27 with Apple Intelligence, `PhotoModel` uses Apple's on-device model, and photos never leave the phone.
  Test it on an iPhone, as it doesn't work in the simulator, which acts like an iPhone without it.
- On other iPhones, the server has Claude read it (`/api/recipes/scan`), but only if the person agrees. The app
  asks once, and Settings can change the answer.

If the model fails, the first result is used. When no model has read the photo and a word in the name looks misread,
`TitleSuggestion` offers a likelier one to tap. It asks Apple's on-device model (iOS 26 with Apple Intelligence), or
compares the name to a list of cooking words on other iPhones.

For links, the server opens the page first. If a site turns it
away, `PageReader` opens the page on the phone and sends the server only the recipe data it holds. Safari's
share sheet does the same with `Share/SharedPage.js`.
