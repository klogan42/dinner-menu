import SwiftUI

struct PlanView: View {
    @Environment(AppModel.self) private var model
    @State private var picking: PickRequest?
    @State private var isAddingRecipe = false

    /// Opened by value, as recipes are. Otherwise a recipe chosen on one of these opens underneath it.
    private enum Screen: Hashable { case calendar, history }

    /// Changes when last week has to be loaded again.
    private struct LastWeekID: Equatable { var today: String, version: Int }

    var body: some View {
        NavigationStack {
            List {
                if model.isOffline { OfflineNote() }
                if model.needsRecipes { WelcomeSection { isAddingRecipe = true } }
                if let today = model.today {
                    Section { TonightRow(day: today) { picking = $0 } }
                }
                Section("This Week") {
                    ForEach(model.upcomingDays.filter { $0.id != model.today?.id }) { day in
                        DayRow(day: day) { picking = $0 }
                    }
                }
                if model.plan != nil { WeekActions() }
                let earlier = model.earlierThisWeek
                if earlier.contains(where: { $0.meal != nil }) {
                    Section {
                        DisclosureGroup("Earlier This Week") {
                            ForEach(earlier) { day in DayRow(day: day) { picking = $0 } }
                        }
                    }
                }
            }
            .overlay {
                if model.plan == nil {
                    if model.isOffline {
                        ContentUnavailableView("You're Offline", systemImage: "wifi.slash", description: Text("Pull down to try again."))
                    } else {
                        ProgressView()
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("Dinner")
            .toolbar {
                ToolbarItemGroup(placement: .primaryAction) {
                    NavigationLink(value: Screen.calendar) { Label("Calendar", systemImage: "calendar") }
                    NavigationLink(value: Screen.history) { Label("History", systemImage: "clock.arrow.circlepath") }
                }
            }
            .navigationDestination(for: Recipe.self) { RecipeView(recipe: $0) }
            .navigationDestination(for: Screen.self) { screen in
                switch screen {
                case .calendar: CalendarView()
                case .history: HistoryView()
                }
            }
            .task { await model.loadRecipes() }
            .task(id: LastWeekID(today: DateKey.make(), version: model.planVersion)) { await model.loadLastWeek() }
            .refreshable {
                await model.refresh()
                await model.loadLastWeek()
            }
            .sheet(item: $picking) { MealPicker($0) }
            .sheet(isPresented: $isAddingRecipe) { RecipeFormView() }
        }
    }
}

struct OfflineNote: View {
    var body: some View {
        Label("You're offline. This may be out of date.", systemImage: "wifi.slash")
            .font(.footnote)
            .foregroundStyle(.secondary)
    }
}

/// Shown until there's a recipe to plan.
private struct WelcomeSection: View {
    let onAdd: () -> Void

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 6) {
                Text("Welcome to Dinner Table").font(Theme.display(.title3))
                Text("Add your family's favorite meals, or start with a few of ours to try things out.")
                    .foregroundStyle(.secondary)
            }
            .padding(.vertical, 4)
            Button("Add a Recipe", systemImage: "plus", action: onAdd)
            StarterRecipesButton()
        }
    }
}

struct StarterRecipesButton: View {
    @Environment(AppModel.self) private var model
    @State private var isAdding = false

    var body: some View {
        Button(isAdding ? "Adding…" : "Add Starter Recipes", systemImage: "sparkles") {
            isAdding = true
            Task {
                await model.addStarterRecipes()
                isAdding = false
            }
        }
        .disabled(isAdding)
    }
}

/// Changes to all of the next seven days at once.
private struct WeekActions: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Section {
            Button("Randomize Week", systemImage: "shuffle") { Task { await model.randomizeWeek() } }
            if model.canRepeatLastWeek {
                Button("Repeat Last Week", systemImage: "repeat") { Task { await model.repeatLastWeek() } }
            }
            if model.upcomingDays.contains(where: { $0.meal?.locked == false }) {
                Button("Clear Week", systemImage: "trash", role: .destructive) { Task { await model.clearWeek() } }
                    .foregroundStyle(.red)
            }
        } footer: {
            Text("Swipe a day to lock it, change it or get another idea. Locked days stay as they are.")
        }
        .disabled(model.isChangingPlan)
    }
}

private struct TonightRow: View {
    let day: PlanDay
    let onPick: (PickRequest) -> Void

    var body: some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text("Tonight")
                    if day.meal?.locked == true { LockIcon() }
                }
                .font(.subheadline)
                .foregroundStyle(.secondary)
                if let meal = day.meal {
                    Text(meal.title).font(Theme.display(.largeTitle))
                    if let note = meal.note { Text(note).foregroundStyle(.secondary) }
                } else {
                    Text("Nothing planned").font(Theme.display(.title))
                }
            }
            .accessibilityElement(children: .combine)
            Spacer()
            Menu {
                DayActions(day: day, onPick: onPick)
            } label: {
                Image(systemName: "ellipsis.circle").font(.title3).accessibilityLabel("More for Tonight")
            }
            .buttonStyle(.borderless)
        }
        .padding(.vertical, 6)
        if let meal = day.meal, meal.recipe.isReal {
            NavigationLink("View Recipe", value: meal.recipe)
        }
        Button(day.meal == nil ? "Choose Dinner" : "Change Dinner") { onPick(PickRequest(day: day)) }
    }
}

private struct LockIcon: View {
    var body: some View {
        Image(systemName: "lock.fill").font(.footnote).foregroundStyle(Theme.accent).accessibilityLabel("Locked")
    }
}

/// One day on the plan. Opens the recipe, or asks what's for dinner when there isn't one.
struct DayRow: View {
    @Environment(AppModel.self) private var model
    let day: PlanDay
    let onPick: (PickRequest) -> Void

    var body: some View {
        Group {
            if let meal = day.meal, meal.recipe.isReal {
                NavigationLink(value: meal.recipe) { label }
            } else {
                Button { onPick(PickRequest(day: day, asksForDetail: true)) } label: { label }.buttonStyle(.plain)
            }
        }
        .swipeActions(edge: .leading) { LockButton(day: day).tint(.indigo) }
        .swipeActions {
            Button("Change", systemImage: "arrow.triangle.2.circlepath") { onPick(PickRequest(day: day)) }.tint(Theme.accent)
            RandomizeButton(title: "Random", day: day).tint(.teal)
        }
        .contextMenu { DayActions(day: day, onPick: onPick) }
    }

    private var label: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(DateKey.date(day.date)?.formatted(.dateTime.weekday(.abbreviated).day()) ?? day.date)
                .foregroundStyle(.secondary)
                .frame(minWidth: 60, alignment: .leading)
            Text(day.meal?.title ?? "Choose dinner")
                .foregroundStyle(day.meal == nil ? Theme.accent : .primary)
            if day.meal?.locked == true { LockIcon() }
            Spacer()
            if let note = day.meal?.note { Text(note).font(.footnote).foregroundStyle(.secondary) }
        }
        .contentShape(.rect)
    }
}

/// Everything that can be done with a day, for a menu.
private struct DayActions: View {
    @Environment(AppModel.self) private var model
    let day: PlanDay
    let onPick: (PickRequest) -> Void

    var body: some View {
        if let meal = day.meal, !meal.recipe.isReal {
            // Straight to where they're eating out, or what the leftovers are from
            if meal.recipe.isLeftovers == true {
                detailButton(meal.leftoversOfTitle == nil ? "Choose Leftovers" : "Change Leftovers", "takeoutbag.and.cup.and.straw")
            } else {
                detailButton(meal.restaurantName == nil ? "Choose Restaurant" : "Change Restaurant", "storefront")
            }
        }
        Button(day.meal == nil ? "Choose Dinner" : "Change Dinner", systemImage: "arrow.triangle.2.circlepath") {
            onPick(PickRequest(day: day))
        }
        RandomizeButton(title: "Random Recipe", day: day)
        LockButton(day: day)
        if day.meal != nil {
            Button("Clear This Day", systemImage: "xmark", role: .destructive) { Task { await model.clear(day.date) } }
        }
    }

    private func detailButton(_ title: String, _ icon: String) -> some View {
        Button(title, systemImage: icon) { onPick(PickRequest(day: day, asksForDetail: true)) }
    }
}

/// Nothing for locked days, or those outside the next seven.
private struct RandomizeButton: View {
    @Environment(AppModel.self) private var model
    let title: String
    let day: PlanDay

    var body: some View {
        if day.meal?.locked != true, model.upcomingDays.contains(where: { $0.date == day.date }) {
            Button(title, systemImage: "dice") { Task { await model.randomize(day.date) } }
        }
    }
}

/// Nothing for days with no meal to keep.
private struct LockButton: View {
    @Environment(AppModel.self) private var model
    let day: PlanDay

    var body: some View {
        if let meal = day.meal {
            Button(meal.locked ? "Unlock" : "Lock", systemImage: meal.locked ? "lock.open" : "lock") {
                Task { await model.setLocked(!meal.locked, on: day.date) }
            }
        }
    }
}
