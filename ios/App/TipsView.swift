import SwiftUI

/// The website's tips, for how things work in the app.
struct TipsView: View {
    private struct Tip: Identifiable {
        var title: String
        var text: String
        var id: String { title }
    }

    private let sections: [(title: String, tips: [Tip])] = [
        ("Dinner", [
            Tip(title: "Randomize Your Week", text: "Randomize Week fills the next 7 days from your recipes. Favorites come up more often, and meals from the last two weeks are skipped when you have enough others. Swipe left on a day and tap Random to change only that one."),
            Tip(title: "Add as You Plan", text: "Type a new meal's name when choosing dinner and tap Add. You can fill in the ingredients later."),
            Tip(title: "Lock a Day", text: "Swipe right on a planned day to lock it. Randomize Week, Repeat Last Week and Clear Week will skip it."),
            Tip(title: "Plan Further Ahead", text: "Tap the calendar to see or change any day, before or after this week."),
            Tip(title: "See What You Just Had", text: "Tap the clock to see your dinners from the past 2 weeks, and when you last had each meal."),
            Tip(title: "Plan Together", text: "Invite your household from Settings to share one plan and shopping list."),
        ]),
        ("Recipes", [
            Tip(title: "Import a Recipe", text: "Tap + to read a recipe from a photo or a link, or share a page from Safari to Dinner Table."),
            Tip(title: "Tags and Filters", text: "Tag recipes with words like quick, grill or soup, then use the filter button to find them. It can also show only favorites, or meals you haven't had in 30 days."),
            Tip(title: "Cook for More or Fewer", text: "Change how many a recipe serves above its ingredients, and the amounts follow."),
        ]),
        ("Shopping", [
            Tip(title: "Your List", text: "Everything the next 7 days need is added up and grouped by aisle. Tick items off as you shop, even offline, or add your own."),
            Tip(title: "Send or Print It", text: "Use the menu to share, copy or print what's left to buy, or to start over."),
        ]),
        ("Spots", [
            Tip(title: "Eating Out", text: "Choose Eat Out for a day, then pick a place. Each restaurant keeps track of when you went."),
            Tip(title: "Overdue a Visit", text: "Use the filter button to find places you haven't been to in 30 days."),
        ]),
    ]

    var body: some View {
        List {
            ForEach(sections, id: \.title) { section in
                Section(section.title) {
                    ForEach(section.tips) { tip in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(tip.title).font(.headline)
                            Text(tip.text).foregroundStyle(.secondary)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle("Tips")
        .navigationBarTitleDisplayMode(.inline)
    }
}
