import SwiftUI

/// Places to eat out, with when they last went.
struct RestaurantsView: View {
    @Environment(AppModel.self) private var model
    @State private var search = ""
    @State private var filter = ListFilter()
    @State private var isAdding = false
    @State private var deleting: Restaurant?

    private var matches: [Restaurant] {
        let restaurants = (model.restaurants ?? []).filter { restaurant in
            (search.isEmpty || restaurant.name.localizedCaseInsensitiveContains(search) || restaurant.cuisine.localizedCaseInsensitiveContains(search))
                && (!filter.favoritesOnly || restaurant.isFavorite)
                && (!filter.overdueOnly || model.isOverdue(restaurant))
        }
        return filter.sorted(restaurants) { model.history(of: $0)?.first }
    }

    var body: some View {
        let matches = matches
        NavigationStack {
            List(matches) { restaurant in
                NavigationLink(value: restaurant) { RestaurantRow(restaurant: restaurant) }
                    .swipeActions(edge: .leading) {
                        FavoriteButton(isFavorite: restaurant.isFavorite) { await model.toggleFavorite(restaurant) }.tint(Theme.accent)
                    }
                    // Red by tint: the destructive role would hide the row before they've confirmed
                    .swipeActions { Button("Delete", systemImage: "trash") { deleting = restaurant }.tint(.red) }
                    .contextMenu {
                        FavoriteButton(isFavorite: restaurant.isFavorite) { await model.toggleFavorite(restaurant) }
                        Button("Delete Restaurant", systemImage: "trash", role: .destructive) { deleting = restaurant }
                    }
            }
            .animation(.default, value: matches.map(\.id))
            .confirmsDeleting($deleting)
            .overlay {
                if !matches.isEmpty {
                    EmptyView()
                } else if !search.isEmpty {
                    ContentUnavailableView.search(text: search)
                } else if filter.hidesAny {
                    ContentUnavailableView {
                        Label("No Matching Restaurants", systemImage: "line.3.horizontal.decrease.circle")
                    } actions: {
                        Button("Clear Filters") { filter = ListFilter() }
                    }
                } else if model.restaurants != nil {
                    ContentUnavailableView("No Restaurants Yet", systemImage: "storefront", description: Text("Tap + to add a favorite spot. You can choose it when you plan to eat out."))
                } else if model.isOffline {
                    ContentUnavailableView("You're Offline", systemImage: "wifi.slash", description: Text("Pull down to try again."))
                } else {
                    ProgressView()
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("Restaurants")
            .navigationDestination(for: Restaurant.self) { RestaurantView(restaurant: $0) }
            .searchable(text: $search, prompt: "Search by name or cuisine")
            .toolbar {
                ToolbarItemGroup(placement: .primaryAction) {
                    FilterMenu(filter: $filter, overdueTitle: "Overdue a Visit", sortTitle: "Last Visited")
                    Button("Add Restaurant", systemImage: "plus") { isAdding = true }
                }
            }
            .task { await model.loadRestaurants() }
            .task { await model.loadHistory(quietly: true) }
            .refreshable {
                await model.loadRestaurants()
                await model.loadHistory(quietly: true)
            }
            .sheet(isPresented: $isAdding) { RestaurantFormView() }
        }
    }
}

private struct RestaurantRow: View {
    @Environment(AppModel.self) private var model
    let restaurant: Restaurant

    private var details: String {
        let visits = model.history(of: restaurant)
        let last = visits.map { $0.first.map(HistoryDate.ago) ?? "No visits yet" }
        let count = visits.flatMap { $0.count > 1 ? "\($0.count) visits" : nil }
        return [restaurant.cuisine, last, count].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(restaurant.name)
                if restaurant.rating > 0 { RatingStars(rating: restaurant.rating).font(.caption2) }
                if !details.isEmpty { Text(details).font(.footnote).foregroundStyle(.secondary) }
                if !restaurant.notes.isEmpty { Text(restaurant.notes).font(.footnote).foregroundStyle(.secondary).lineLimit(1) }
            }
            Spacer()
            if restaurant.isFavorite { FavoriteStar() }
        }
    }
}

private struct RatingStars: View {
    let rating: Double

    var body: some View {
        HStack(spacing: 2) {
            ForEach(1...5, id: \.self) { star in
                Image(systemName: Double(star) <= rating ? "star.fill" : "star")
            }
        }
        .foregroundStyle(Theme.accent)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Rated \(rating.formatted()) out of 5")
    }
}

struct RestaurantView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var isEditing = false
    @State private var deleting: Restaurant?
    private let opened: Restaurant

    init(restaurant: Restaurant) { opened = restaurant }

    /// The latest copy, or the one it was opened with if it's gone.
    private var restaurant: Restaurant { model.restaurants?.first { $0.id == opened.id } ?? opened }

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text(restaurant.name).font(Theme.display(.title))
                    if !restaurant.cuisine.isEmpty { Text(restaurant.cuisine).foregroundStyle(.secondary) }
                    if restaurant.rating > 0 { RatingStars(rating: restaurant.rating) }
                }
            }
            if !restaurant.notes.isEmpty {
                Section("Notes") { Text(restaurant.notes) }
            }
            if let visits = model.history(of: restaurant) {
                Section(visits.isEmpty ? "Visits" : visits.count == 1 ? "1 Visit" : "\(visits.count) Visits") {
                    if visits.isEmpty { Text("Not yet").foregroundStyle(.secondary) }
                    ForEach(visits, id: \.self) { LabeledContent(HistoryDate.full($0), value: HistoryDate.ago($0)) }
                }
            }
            Section {
                Button("Delete Restaurant", role: .destructive) { deleting = restaurant }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .primaryAction) {
                FavoriteButton(isFavorite: restaurant.isFavorite) { await model.toggleFavorite(restaurant) }
                Button("Edit") { isEditing = true }.disabled(model.isTogglingFavorite(restaurant.id))
            }
        }
        .task { await model.loadHistory(quietly: true) }
        .confirmsDeleting($deleting) { dismiss() }
        .sheet(isPresented: $isEditing) { RestaurantFormView(editing: restaurant) }
    }
}

/// Adds a restaurant, or edits a saved one.
struct RestaurantFormView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    /// The restaurant being edited, or nil to add a new one.
    private let editing: Restaurant?
    @State private var restaurant: API.NewRestaurant
    @State private var isSaving = false
    @State private var errorMessage: String?

    init(editing: Restaurant? = nil) {
        self.editing = editing
        _restaurant = State(initialValue: editing.map {
            API.NewRestaurant(name: $0.name, cuisine: $0.cuisine, rating: $0.rating, notes: $0.notes, isFavorite: $0.isFavorite)
        } ?? API.NewRestaurant(name: ""))
    }

    private var name: String { restaurant.name.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        NavigationStack {
            Form {
                if let errorMessage {
                    Label(errorMessage, systemImage: "exclamationmark.triangle").foregroundStyle(.red)
                }
                Section {
                    TextField("Name", text: $restaurant.name)
                    TextField("Cuisine, like Italian or Mexican", text: $restaurant.cuisine)
                    LabeledContent("Rating") { RatingPicker(rating: $restaurant.rating) }
                }
                Section("Notes") {
                    TextField("What do you like to order here?", text: $restaurant.notes, axis: .vertical).lineLimit(3...)
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle(editing == nil ? "Add Restaurant" : "Edit Restaurant")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSaving ? "Saving…" : "Save") { Task { await save() } }.disabled(name.isEmpty || isSaving)
                }
            }
            // Don't lose what's been typed to a stray swipe
            .interactiveDismissDisabled(!name.isEmpty || isSaving)
        }
    }

    private func save() async {
        isSaving = true
        errorMessage = nil
        defer { isSaving = false }
        // As long as the server allows
        var new = restaurant
        new.name = String(name.prefix(255))
        new.cuisine = String(restaurant.cuisine.trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))
        new.notes = String(restaurant.notes.prefix(2000))
        do {
            if let editing {
                try await model.updateRestaurant(editing.id, to: new)
            } else {
                try await model.addRestaurant(new)
            }
            dismiss()
        } catch let error as APIError {
            errorMessage = error.localizedDescription
        } catch {
            errorMessage = "Check your connection and try again."
        }
    }
}

/// Five stars to tap. Tapping the current rating again clears it.
private struct RatingPicker: View {
    @Binding var rating: Double

    var body: some View {
        HStack(spacing: 0) {
            ForEach(1...5, id: \.self) { star in
                Button { rating = rating == Double(star) ? 0 : Double(star) } label: {
                    Image(systemName: Double(star) <= rating ? "star.fill" : "star")
                        .foregroundStyle(Theme.accent)
                        .frame(width: 36, height: 44)
                        .contentShape(.rect)
                }
                .buttonStyle(.borderless)
            }
        }
        .accessibilityElement(children: .ignore)
        // The row it's in supplies the "Rating" label
        .accessibilityValue(rating > 0 ? "\(rating.formatted()) out of 5" : "None")
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: rating = min(rating.rounded(.down) + 1, 5)
            case .decrement: rating = max(rating.rounded(.up) - 1, 0)
            @unknown default: break
            }
        }
    }
}
