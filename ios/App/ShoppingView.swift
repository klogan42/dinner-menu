import SwiftUI

struct ShoppingView: View {
    @Environment(AppModel.self) private var model
    @State private var newItem = ""
    @State private var isConfirmingReset = false
    @FocusState private var isAdding: Bool

    private var aisles: [ShoppingAisle] { model.plan?.shopping ?? [] }
    private var items: [ShoppingItem] { aisles.flatMap(\.items) }
    private var doneCount: Int { items.filter(\.checked).count }

    /// Planned meals that can't add anything to the list.
    private var mealsWithoutIngredients: [String] {
        let titles = model.upcomingDays.compactMap(\.meal).filter { $0.recipe.isReal && $0.recipe.ingredients.isEmpty }.map(\.title)
        return titles.enumerated().filter { titles.firstIndex(of: $1) == $0 }.map(\.element)
    }

    var body: some View {
        NavigationStack {
            List {
                if model.isOffline {
                    Label(
                        model.unsentCount > 0 ? "You're offline. Your changes will sync later." : "You're offline. This may be out of date.",
                        systemImage: "wifi.slash"
                    )
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                }
                Section {
                    TextField("Add an item", text: $newItem)
                        .focused($isAdding)
                        .submitLabel(.done)
                        .onSubmit(add)
                } footer: {
                    Text("For the next 7 days\(items.isEmpty ? "" : " · \(doneCount) of \(items.count) done")")
                }
                ForEach(aisles) { aisle in
                    Section(aisle.aisle) {
                        ForEach(aisle.items) { ItemRow(item: $0) }
                    }
                }
                if aisles.isEmpty && model.plan != nil {
                    Text("Nothing yet. Plan meals that have ingredients, or add an item.").foregroundStyle(.secondary)
                }
                if !mealsWithoutIngredients.isEmpty {
                    Text("No ingredients saved for \(mealsWithoutIngredients.formatted(.list(type: .and))).")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .listRowBackground(Color.clear)
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("Shopping")
            .toolbar { ToolbarItem(placement: .primaryAction) { menu } }
            .alert("Start over?", isPresented: $isConfirmingReset) {
                Button("Start Over", role: .destructive) { model.update(.reset) }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("This unticks everything and removes the items you added and ticked.")
            }
            .refreshable { await model.refresh() }
        }
    }

    private var menu: some View {
        let text = model.plan?.shoppingText ?? ""
        return Menu {
            Group {
                ShareLink(item: text) { Label("Share or Copy List", systemImage: "square.and.arrow.up") }
                Button("Print List", systemImage: "printer") { Self.print(text) }
            }
            .disabled(text.isEmpty)
            Button("Start Over", systemImage: "arrow.counterclockwise") { isConfirmingReset = true }
                .disabled(doneCount == 0)
        } label: {
            Label("More", systemImage: "ellipsis.circle")
        }
    }

    private static func print(_ text: String) {
        let info = UIPrintInfo.printInfo()
        info.jobName = "Shopping List"
        info.outputType = .grayscale
        let formatter = UISimpleTextPrintFormatter(text: "Shopping List\n\n\(text)")
        formatter.font = .systemFont(ofSize: 14)
        formatter.perPageContentInsets = UIEdgeInsets(top: 54, left: 54, bottom: 54, right: 54)
        let controller = UIPrintInteractionController.shared
        controller.printInfo = info
        controller.printFormatter = formatter
        controller.present(animated: true)
    }

    private func add() {
        let name = newItem.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return }
        model.update(.add(id: UUID().uuidString, name: String(name.prefix(200))))
        newItem = ""
        isAdding = true
    }
}

private struct ItemRow: View {
    @Environment(AppModel.self) private var model
    let item: ShoppingItem

    var body: some View {
        Button {
            model.update(.check(key: item.key, checked: !item.checked))
        } label: {
            HStack {
                Image(systemName: item.checked ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(item.checked ? Theme.accent : .secondary)
                Text(item.name)
                    .strikethrough(item.checked)
                    .foregroundStyle(item.checked ? .secondary : .primary)
                Spacer()
                Text(item.amount).font(.footnote).foregroundStyle(.secondary)
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(item.name) \(item.amount)")
        .accessibilityAddTraits(item.checked ? [.isButton, .isSelected] : .isButton)
        .swipeActions {
            if let id = item.customId {
                Button("Delete", role: .destructive) { model.update(.remove(id: id)) }
            }
        }
    }
}
