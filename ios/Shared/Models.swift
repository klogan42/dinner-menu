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
}

/// One change to the shopping list, as PATCH /api/shopping-list takes it. Safe to send twice.
enum ShoppingAction: Codable, Hashable {
    case check(key: String, checked: Bool)
    case add(id: String, name: String)
    case remove(id: String)

    private enum CodingKeys: String, CodingKey { case type, key, checked, id, name }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        switch try c.decode(String.self, forKey: .type) {
        case "check": self = .check(key: try c.decode(String.self, forKey: .key), checked: try c.decode(Bool.self, forKey: .checked))
        case "add": self = .add(id: try c.decode(String.self, forKey: .id), name: try c.decode(String.self, forKey: .name))
        case "remove": self = .remove(id: try c.decode(String.self, forKey: .id))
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
}
