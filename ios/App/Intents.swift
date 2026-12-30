import AppIntents

struct TonightIntent: AppIntent {
    static let title: LocalizedStringResource = "What's for Dinner"
    static let description = IntentDescription("Tells you tonight's planned dinner.")

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let api = try API.signedIn()
        // Without a connection, the saved plan is better than an error
        let plan: Plan? = if let latest = try? await api.plan(days: 1) { latest } else { LocalStore.plan }
        guard let plan else { return .result(dialog: "I couldn't reach Dinner Table.") }
        guard let meal = plan.day(DateKey.make())?.meal else { return .result(dialog: "Nothing is planned for tonight.") }
        return .result(dialog: "Tonight is \(meal.title).")
    }
}

struct AddShoppingItemIntent: AppIntent {
    static let title: LocalizedStringResource = "Add to Shopping List"
    static let description = IntentDescription("Adds an item to your Dinner Table shopping list.")

    @Parameter(title: "Item", requestValueDialog: "What should I add?")
    var item: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        try await API.signedIn().updateShopping(.add(id: UUID().uuidString, name: String(item.prefix(200))))
        return .result(dialog: "Added \(item).")
    }
}

struct DinnerTableShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: TonightIntent(),
            phrases: ["What's for dinner in \(.applicationName)", "What's tonight on \(.applicationName)"],
            shortTitle: "What's for Dinner",
            systemImageName: "fork.knife"
        )
        AppShortcut(
            intent: AddShoppingItemIntent(),
            phrases: ["Add to my \(.applicationName) shopping list", "Add an item to \(.applicationName)"],
            shortTitle: "Add to Shopping List",
            systemImageName: "cart.badge.plus"
        )
    }
}
