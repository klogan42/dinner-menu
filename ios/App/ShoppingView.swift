import SwiftUI

struct ShoppingView: View {
    @Environment(AppModel.self) private var model
    @State private var newItem = ""
    @FocusState private var isAdding: Bool

    private var aisles: [ShoppingAisle] { model.plan?.shopping ?? [] }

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
                TextField("Add an item", text: $newItem)
                    .focused($isAdding)
                    .submitLabel(.done)
                    .onSubmit(add)
                ForEach(aisles) { aisle in
                    Section(aisle.aisle) {
                        ForEach(aisle.items) { ItemRow(item: $0) }
                    }
                }
                if aisles.isEmpty && model.plan != nil {
                    Text("Nothing yet. Plan meals that have ingredients, or add an item.").foregroundStyle(.secondary)
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background)
            .navigationTitle("Shopping")
            .refreshable { await model.refresh() }
            .task {
                // Pick up what others tick off while this list is open
                while !Task.isCancelled {
                    await model.refresh()
                    try? await Task.sleep(for: .seconds(20))
                }
            }
        }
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
