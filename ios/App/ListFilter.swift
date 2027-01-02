import SwiftUI

/// What the Recipes and Restaurants tabs are narrowed down to, and their order.
struct ListFilter: Equatable {
    var favoritesOnly = false
    /// Only what they haven't had in 30 days.
    var overdueOnly = false
    /// Recipes with any of these tags. Empty for all of them.
    var tags: Set<String> = []
    /// Most recent first, instead of favorites first.
    var sortsByLastEaten = false

    /// Whether anything could be hidden.
    var hidesAny: Bool { favoritesOnly || overdueOnly || !tags.isEmpty }

    /// Puts what was eaten last first, and what never was at the end, if that's the chosen order.
    func sorted<Item>(_ items: [Item], lastEaten: (Item) -> String?) -> [Item] {
        guard sortsByLastEaten else { return items }
        let dates: [String] = items.map { lastEaten($0) ?? "" }
        // Those from the same day stay in the order they were
        let order = items.indices.sorted { a, b in
            dates[a] == dates[b] ? a < b : dates[a] > dates[b]
        }
        return order.map { items[$0] }
    }
}

/// Toolbar button for changing a `ListFilter`.
struct FilterMenu: View {
    @Binding var filter: ListFilter
    let overdueTitle: String
    let sortTitle: String
    var tags: [String] = []

    var body: some View {
        Menu {
            Toggle("Favorites Only", systemImage: "star", isOn: $filter.favoritesOnly)
            Toggle(overdueTitle, systemImage: "hourglass", isOn: $filter.overdueOnly)
            Picker("Sort By", selection: $filter.sortsByLastEaten) {
                Text("Favorites First").tag(false)
                Text(sortTitle).tag(true)
            }
            if !tags.isEmpty {
                Section("Tags") {
                    ForEach(tags, id: \.self) { tag in
                        Toggle(tag, isOn: Binding {
                            filter.tags.contains(tag)
                        } set: { isOn in
                            if isOn { filter.tags.insert(tag) } else { filter.tags.remove(tag) }
                        })
                    }
                }
            }
            if filter != ListFilter() {
                Button("Clear Filters", systemImage: "xmark") { filter = ListFilter() }
            }
        } label: {
            Label("Filter", systemImage: filter == ListFilter() ? "line.3.horizontal.decrease.circle" : "line.3.horizontal.decrease.circle.fill")
        }
        // Several can be chosen at once
        .menuActionDismissBehavior(.disabled)
    }
}

struct FavoriteStar: View {
    var body: some View {
        Image(systemName: "star.fill").foregroundStyle(Theme.accent).accessibilityLabel("Favorite")
    }
}

/// Star button that makes something a favorite or stops it being one.
struct FavoriteButton: View {
    let isFavorite: Bool
    let toggle: () async -> Void

    var body: some View {
        Button(isFavorite ? "Remove from Favorites" : "Add to Favorites", systemImage: isFavorite ? "star.fill" : "star") {
            Task { await toggle() }
        }
    }
}
