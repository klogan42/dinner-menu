import SwiftUI

/// Who shares this plan, with ways to invite, join, remove and leave.
struct HouseholdView: View {
    @Environment(AppModel.self) private var model
    /// Nil until they've loaded.
    @State private var members: [HouseholdMember]?
    @State private var invite: URL?
    @State private var joinLink = ""
    @State private var removing: HouseholdMember?
    @State private var isConfirmingJoin = false
    @State private var isWorking = false
    @State private var errorMessage: String?

    private var you: HouseholdMember? { members?.first(where: \.isYou) }

    /// The invite in a pasted link, like https://dinnertable.space/join/abc.
    private var joinToken: String? {
        let parts = joinLink.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: "/")
        guard let join = parts.lastIndex(of: "join"), join + 1 < parts.count else { return nil }
        let token = parts[join + 1].prefix { $0 != "?" && $0 != "#" }
        return token.isEmpty ? nil : String(token)
    }

    var body: some View {
        List {
            if let errorMessage {
                Label(errorMessage, systemImage: "exclamationmark.triangle").foregroundStyle(.red)
            }
            Section {
                if let members {
                    if members.count > 1 {
                        ForEach(members) { member in row(member) }
                    } else {
                        Text("Only you so far").foregroundStyle(.secondary)
                    }
                } else if errorMessage == nil {
                    ProgressView().frame(maxWidth: .infinity)
                }
            } footer: {
                Text("Everyone shares one plan, recipe collection and shopping list, and can make changes.")
            }
            Section {
                if let invite {
                    ShareLink(item: invite, subject: Text("Join my dinner plan")) {
                        Label("Share Invite Link", systemImage: "square.and.arrow.up")
                    }
                } else {
                    Button("Invite Someone", systemImage: "person.badge.plus") {
                        work { invite = try await API.signedIn().createInvite() }
                    }
                }
            } footer: {
                if invite != nil { Text("The link works for 7 days, and anyone who has it can join.") }
            }
            Section("Join Another Plan") {
                TextField("Paste an invite link", text: $joinLink)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.never)
                    .keyboardType(.URL)
                Button("Join") { isConfirmingJoin = true }.disabled(joinToken == nil)
            }
        }
        .disabled(isWorking)
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle("Household")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
        .alert("Join this plan?", isPresented: $isConfirmingJoin) {
            Button("Join") { join() }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("You'll share their plan, recipes and shopping list. Your own are kept, and come back if you leave.")
        }
        .alert(
            removing?.isYou == true ? "Leave this plan?" : "Remove \(removing?.name ?? "")?",
            isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
            presenting: removing
        ) { member in
            Button(member.isYou ? "Leave" : "Remove", role: .destructive) { remove(member) }
            Button("Cancel", role: .cancel) {}
        } message: { member in
            Text(member.isYou ? "You'll go back to your own recipes and meals." : "They'll go back to their own recipes and meals.")
        }
    }

    private func row(_ member: HouseholdMember) -> some View {
        HStack {
            Text(member.name) + Text(member.isYou ? " (you)" : "").foregroundStyle(.secondary)
            Spacer()
            // The owner can't leave, as it's their plan
            if !member.isOwner && (member.isYou || you?.isOwner == true) {
                Button(member.isYou ? "Leave" : "Remove") { removing = member }
                    .buttonStyle(.borderless)
                    .accessibilityLabel(member.isYou ? "Leave this plan" : "Remove \(member.name)")
            }
        }
    }

    private func load() async {
        do {
            members = try await API.signedIn().household()
            errorMessage = nil
        } catch {
            show(error)
        }
    }

    private func join() {
        guard let joinToken else { return }
        work {
            do {
                try await model.switchPlan { try await $0.joinHousehold(invite: joinToken) }
            } catch APIError.server(status: 409, _) {
                errorMessage = "Other people share your plan. Remove them before joining another."
                return
            }
            joinLink = ""
            invite = nil // it was for the other plan
            await load()
        }
    }

    private func remove(_ member: HouseholdMember) {
        work {
            if member.isYou {
                try await model.switchPlan { try await $0.removeMember(member.id) }
                invite = nil
            } else {
                try await API.signedIn().removeMember(member.id)
            }
            await load()
        }
    }

    /// Runs one thing at a time, showing what went wrong.
    private func work(_ action: @escaping () async throws -> Void) {
        guard !isWorking else { return }
        isWorking = true
        errorMessage = nil
        Task {
            do { try await action() } catch { show(error) }
            isWorking = false
        }
    }

    private func show(_ error: Error) {
        switch error {
        case is CancellationError: break
        case let error as URLError where error.code == .cancelled: break
        case let error as APIError: errorMessage = error.localizedDescription
        default: errorMessage = "Check your connection and try again."
        }
    }
}
