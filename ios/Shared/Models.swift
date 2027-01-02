import Foundation

struct Ingredient: Codable, Hashable {
    var name: String
    var amount: String
    var unit: String

    /// As one line of text, like "2 cups rice".
    var line: String {
        [amount, unit, name]
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .joined(separator: " ")
    }
}

struct Recipe: Codable, Hashable, Identifiable {
    var id: String
    var title: String
    var description: String
    var ingredients: [Ingredient]
    var steps: [String]
    var prepTimeMinutes: Int
    var cookTimeMinutes: Int
    var servings: Int
    var isFavorite: Bool
    var isEatOut: Bool?
    var isLeftovers: Bool?
    var sourceUrl: String?
    var tags: [String]?

    var totalMinutes: Int { prepTimeMinutes + cookTimeMinutes }
    /// False for the built-in "Eat Out" and "Leftovers" entries.
    var isReal: Bool { isEatOut != true && isLeftovers != true }
}

struct Restaurant: Codable, Hashable, Identifiable {
    var id: String
    var name: String
    var cuisine: String
    /// Out of 5, or 0 for none.
    var rating: Double
    var notes: String
    var isFavorite: Bool
}

struct HouseholdMember: Codable, Hashable, Identifiable {
    var id: String
    var name: String
    var isYou: Bool
    /// The person whose plan it is. Everyone else joined it.
    var isOwner: Bool
}

struct Meal: Codable, Hashable {
    var recipe: Recipe
    var restaurantName: String?
    var leftoversOfTitle: String?
    var locked: Bool

    /// What to call dinner: the restaurant or original meal when there is one.
    var title: String { restaurantName ?? leftoversOfTitle ?? recipe.title }

    var note: String? {
        if !recipe.isReal { return title == recipe.title ? nil : recipe.title }
        return recipe.totalMinutes > 0 ? "\(recipe.totalMinutes) min" : nil
    }
}

struct PlanDay: Codable, Hashable, Identifiable {
    /// YYYY-MM-DD, in the user's own calendar.
    var date: String
    var meal: Meal?
    var id: String { date }
}

/// What a day holds as GET /api/mealhistory has it: ids only, which changing a day needs.
struct MealEntry: Codable, Hashable {
    var recipeId: String?
    var restaurantId: String?
    var leftoversOfId: String?
    /// Randomize and Clear leave locked days alone.
    var locked: Bool?
}

/// One day's new meal, as PUT /api/mealhistory takes it. No recipe clears the day.
struct MealChange: Encodable, Hashable {
    var date: String
    var recipeId: String?
    /// Where, when eating out. Leaving this or `leftoversOfId` out removes what was there.
    var restaurantId: String?
    var leftoversOfId: String?
    /// Nil keeps it as it was.
    var locked: Bool?

    private enum CodingKeys: String, CodingKey { case date, recipeId, restaurantId, leftoversOfId, locked }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(date, forKey: .date)
        // The server tells "clear this day" (null) apart from a missing field
        try c.encode(recipeId, forKey: .recipeId)
        try c.encodeIfPresent(restaurantId, forKey: .restaurantId)
        try c.encodeIfPresent(leftoversOfId, forKey: .leftoversOfId)
        try c.encodeIfPresent(locked, forKey: .locked)
    }
}

extension MealChange {
    /// Makes a day the same as an entry. Used to put a day back, or to copy one to another.
    init(_ date: String, like entry: MealEntry?) {
        self.init(
            date: date, recipeId: entry?.recipeId, restaurantId: entry?.restaurantId,
            leftoversOfId: entry?.leftoversOfId, locked: entry?.locked ?? false
        )
    }
}

struct ShoppingItem: Codable, Hashable, Identifiable {
    var key: String
    var name: String
    var amount: String
    var checked: Bool
    /// Set for items someone typed in.
    var customId: String?
    var id: String { key }
}

struct ShoppingAisle: Codable, Hashable, Identifiable {
    var aisle: String
    var items: [ShoppingItem]
    var id: String { aisle }
}

/// The answer from GET /api/plan.
struct Plan: Codable, Hashable {
    var days: [PlanDay]
    var shopping: [ShoppingAisle]

    func day(_ key: String) -> PlanDay? { days.first { $0.date == key } }

    /// What's left to buy, as plain text to send or print.
    var shoppingText: String {
        shopping.compactMap { group in
            let items = group.items.filter { !$0.checked }
            guard !items.isEmpty else { return nil }
            return ([group.aisle] + items.map { "- \($0.name)\($0.amount.isEmpty ? "" : ": \($0.amount)")" }).joined(separator: "\n")
        }
        .joined(separator: "\n\n")
    }
}

/// One change to the shopping list, as PATCH /api/shopping-list takes it. Safe to send twice.
enum ShoppingAction: Codable, Hashable {
    case check(key: String, checked: Bool)
    case add(id: String, name: String)
    case remove(id: String)
    /// Unticks everything and removes the typed-in items that were ticked.
    case reset

    private enum CodingKeys: String, CodingKey { case type, key, checked, id, name }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        switch try c.decode(String.self, forKey: .type) {
        case "check": self = .check(key: try c.decode(String.self, forKey: .key), checked: try c.decode(Bool.self, forKey: .checked))
        case "add": self = .add(id: try c.decode(String.self, forKey: .id), name: try c.decode(String.self, forKey: .name))
        case "remove": self = .remove(id: try c.decode(String.self, forKey: .id))
        case "reset": self = .reset
        case let other: throw DecodingError.dataCorruptedError(forKey: .type, in: c, debugDescription: "Unknown action \(other)")
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case let .check(key, checked):
            try c.encode("check", forKey: .type)
            try c.encode(key, forKey: .key)
            try c.encode(checked, forKey: .checked)
        case let .add(id, name):
            try c.encode("add", forKey: .type)
            try c.encode(id, forKey: .id)
            try c.encode(name, forKey: .name)
        case let .remove(id):
            try c.encode("remove", forKey: .type)
            try c.encode(id, forKey: .id)
        case .reset:
            try c.encode("reset", forKey: .type)
        }
    }
}

extension Plan {
    /// Shows a change right away. The server picks the real aisle for new items on the next refresh.
    mutating func apply(_ action: ShoppingAction) {
        switch action {
        case let .check(key, checked):
            for a in shopping.indices {
                for i in shopping[a].items.indices where shopping[a].items[i].key == key {
                    shopping[a].items[i].checked = checked
                }
            }
        case let .add(id, name):
            let key = "custom:\(id)"
            guard !shopping.contains(where: { $0.items.contains { $0.key == key } }) else { return }
            let item = ShoppingItem(key: key, name: name, amount: "", checked: false, customId: id)
            if let other = shopping.firstIndex(where: { $0.aisle == "Other" }) {
                shopping[other].items.append(item)
            } else {
                shopping.append(ShoppingAisle(aisle: "Other", items: [item]))
            }
        case let .remove(id):
            for a in shopping.indices { shopping[a].items.removeAll { $0.customId == id } }
            shopping.removeAll { $0.items.isEmpty }
        case .reset:
            for a in shopping.indices {
                shopping[a].items.removeAll { $0.customId != nil && $0.checked }
                for i in shopping[a].items.indices { shopping[a].items[i].checked = false }
            }
            shopping.removeAll { $0.items.isEmpty }
        }
    }
}

enum DateKey {
    static func make(_ date: Date = .now, calendar: Calendar = .current) -> String {
        // Always Gregorian, whatever calendar the phone displays
        var gregorian = Calendar(identifier: .gregorian)
        gregorian.timeZone = calendar.timeZone
        let c = gregorian.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }

    static func date(_ key: String) -> Date? {
        let parts = key.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return Calendar(identifier: .gregorian).date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
    }

    /// The day a number of days after another, or before it when negative.
    static func adding(_ days: Int, to key: String) -> String {
        guard let start = date(key), let day = Calendar(identifier: .gregorian).date(byAdding: .day, value: days, to: start) else { return key }
        return make(day)
    }

    /// Days in a row, starting a number of days from today, or before it when negative.
    static func days(_ count: Int, from offset: Int = 0) -> [String] {
        let today = make()
        return (0..<count).map { adding(offset + $0, to: today) }
    }

    /// Like "Tuesday, January 5".
    static func long(_ key: String) -> String {
        date(key)?.formatted(.dateTime.weekday(.wide).month(.wide).day()) ?? key
    }
}
