export default function PrivacyPage() {
  return (
    <div className="max-w-2xl mx-auto py-12 px-4">
      <h1 className="text-3xl font-display text-amber-900 mb-6">Privacy Policy</h1>
      <div className="prose prose-amber text-amber-800/80 text-sm">
        <p>
          Your data is private and never sold or shared with advertisers. If you invite people to your
          household, they can see and change your shared recipes, plan and shopping list.
        </p>
        <p className="mt-4">
          In the iPhone app you can start with only a name. We store that name with your recipes, dinner
          history and shopping list. The key that opens your plan is saved in your own iCloud Keychain, if
          you have it turned on. You can delete everything from the app&rsquo;s Settings.
        </p>
        <p className="mt-4">
          The iPhone app can fill in a recipe from a photo. The photo is read on your iPhone unless you agree
          to have it read by Claude, an AI made by Anthropic. If you agree, your photos are sent through
          Dinner Table to Anthropic, which may keep them for up to 30 days. Dinner Table doesn&rsquo;t keep
          them. You can change your mind in the app&rsquo;s Settings.
        </p>
      </div>
    </div>
  );
}
