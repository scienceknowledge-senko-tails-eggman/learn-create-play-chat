/*
 * What it does: The site's main places as watch and TV screens: votes, chat, lessons, people and account.
 * Branch: main
 * Connects to: SiteClient.swift, PipQuiz.swift, community/governance.py, pillars/learn/lessons.json
 */
import SwiftUI

/// Loads something from the site, and shows a spinner or a "Try again" button until it is there.
private struct Loader<Content: View>: View {
    let isReady: Bool
    let load: () async throws -> Void
    @ViewBuilder let content: () -> Content
    @State private var problem: String?
    @State private var attempt = 0

    var body: some View {
        Group {
            if isReady {
                content()
            } else if let problem {
                VStack {
                    Text(problem).multilineTextAlignment(.center)
                    Button("Try again") { attempt += 1 }
                }
            } else {
                ProgressView("Loading…")
            }
        }
        .task(id: attempt) {
            problem = nil
            do { try await load() } catch is CancellationError {} catch { problem = error.localizedDescription }
        }
    }
}

// MARK: Town Square votes

private struct Proposal: Decodable, Identifiable {
    let id: String
    let title: String
    let summary: String?
    let approvals: Int
    let rejections: Int
    let myVote: String?
    let myConfirmed: Bool?
    let confirmUntil: Int?
    let ownerDecision: String?
    let finalOutcome: String?
    let githubState: String?

    var isOpen: Bool { finalOutcome == nil && !["merged", "closed"].contains(githubState ?? "") }
}

private struct ProposalList: Decodable {
    let threshold: Int
    let canVote: Bool
    var proposals: [Proposal]
}

private struct VoteAnswer: Decodable { let proposal: Proposal }

struct VotesScreen: View {
    @EnvironmentObject private var site: SiteClient
    @State private var list: ProposalList?

    var body: some View {
        Loader(isReady: list != nil, load: load) {
            List {
                let open = list?.proposals.filter(\.isOpen) ?? []
                if open.isEmpty { Text("Nothing to vote on right now.") }
                ForEach(open) { proposal in
                    NavigationLink {
                        ProposalScreen(proposal: proposal, needed: list?.threshold ?? 0, canVote: list?.canVote ?? false)
                    } label: {
                        VStack(alignment: .leading) {
                            Text(proposal.title)
                            Text("👍 \(proposal.approvals) · 👎 \(proposal.rejections)").font(.footnote)
                        }
                    }
                }
            }
        }
        .navigationTitle("Votes")
    }

    private func load() async throws {
        list = try await site.load("api/governance", query: ["sync": "0"])
    }
}

private struct ProposalScreen: View {
    @EnvironmentObject private var site: SiteClient
    @State var proposal: Proposal
    let needed: Int
    let canVote: Bool
    @State private var problem: String?
    @State private var isSending = false

    var body: some View {
        List {
            Text(proposal.title).bold()
            if let summary = proposal.summary { Text(summary) }
            if proposal.ownerDecision == "paused" { Text("Paused for safety") }
            Text("👍 \(proposal.approvals) · 👎 \(proposal.rejections) · \(needed) needed")
            if canVote {
                voteButton("Approve", vote: "approve")
                voteButton("Reject", vote: "reject")
                if proposal.confirmUntil != nil, proposal.myVote != nil, proposal.myConfirmed != true {
                    Button("Confirm my vote") { Task { await send("confirm") } }.disabled(isSending)
                }
            } else {
                Text("Sign in with GitHub in Account to vote. One account, one vote.")
            }
            if let problem { Text(problem) }
        }
    }

    private func voteButton(_ label: String, vote: String) -> some View {
        let isMine = proposal.myVote == vote
        return Button(isMine ? "✓ \(label) (tap to undo)" : label) {
            Task { await send(isMine ? "clear" : vote) }
        }
        .disabled(isSending)
    }

    private func send(_ vote: String) async {
        isSending = true
        defer { isSending = false }
        do {
            let answer: VoteAnswer = try await site.load(
                "api/governance/vote", body: ["proposalId": proposal.id, "vote": vote])
            proposal = answer.proposal
            problem = nil
        } catch {
            problem = error.localizedDescription
        }
    }
}

// MARK: Chat rooms

private struct Room: Decodable, Identifiable {
    let id: String
    let name: String
    let kind: String
    let provider: String?
    let hidden: Int

    /// Voice rooms and rooms on Discord or Telegram need a bigger device.
    var opensHere: Bool { provider == nil && kind != "voice" && hidden == 0 }
}

private struct RoomList: Decodable { let rooms: [Room] }

private struct Message: Decodable, Identifiable {
    let id: Int
    let author: String
    let body: String
    let logo: String?
}

private struct MessageList: Decodable { let messages: [Message] }

struct RoomsScreen: View {
    @EnvironmentObject private var site: SiteClient
    @State private var rooms: [Room]?

    var body: some View {
        Loader(isReady: rooms != nil, load: load) {
            List(rooms ?? []) { room in
                NavigationLink(room.name) { RoomScreen(room: room) }
            }
        }
        .navigationTitle("Chat")
    }

    private func load() async throws {
        if site.session == nil { try await site.startSession() }
        let list: RoomList = try await site.load("api/rooms")
        rooms = list.rooms.filter(\.opensHere)
    }
}

private struct RoomScreen: View {
    let room: Room
    @EnvironmentObject private var site: SiteClient
    @State private var messages: [Message] = []
    @State private var draft = ""
    @State private var problem: String?
    @State private var isSending = false
    /// The server sends at most this many messages at once (see room_messages in community/server.py).
    private let messagesPerAnswer = 100
    private let refreshSeconds = 5

    var body: some View {
        ScrollViewReader { reader in
            List {
                ForEach(messages) { message in
                    VStack(alignment: .leading) {
                        Text("\(message.logo ?? "👤") \(message.author)").font(.footnote).bold()
                        Text(message.body)
                    }
                    // A remote can only scroll to something it can focus.
                    .focusable()
                    .id(message.id)
                }
                TextField("Write a message", text: $draft).onSubmit { Task { await send() } }
                Button("Send") { Task { await send() } }
                    .disabled(isSending || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                if let problem { Text(problem) }
            }
            .onChange(of: messages.last?.id) { _, newest in
                if let newest { reader.scrollTo(newest, anchor: .bottom) }
            }
        }
        .navigationTitle(room.name)
        .task {
            while !Task.isCancelled {
                await refresh()
                try? await Task.sleep(for: .seconds(refreshSeconds))
            }
        }
    }

    private func refresh() async {
        do {
            var received = messagesPerAnswer
            while received == messagesPerAnswer {
                let list: MessageList = try await site.load(
                    "api/messages", query: ["room": room.id, "after": String(messages.last?.id ?? 0)])
                add(list.messages)
                received = list.messages.count
            }
            problem = nil
        } catch {
            if !Task.isCancelled { problem = error.localizedDescription }
        }
    }

    private func add(_ received: [Message]) {
        let newest = messages.last?.id ?? 0
        // A small screen only needs the recent part of the conversation.
        messages = Array((messages + received.filter { $0.id > newest }).suffix(messagesPerAnswer))
    }

    private func send() async {
        let words = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !words.isEmpty, !isSending else { return }
        isSending = true
        defer { isSending = false }
        do {
            let list: MessageList = try await site.load(
                "api/messages", body: ["room": room.id, "message": words, "after": messages.last?.id ?? 0])
            draft = ""
            add(list.messages)
        } catch {
            problem = error.localizedDescription
        }
    }
}

// MARK: Lessons

private struct Lesson: Decodable, Identifiable {
    let id: String
    let subject: String
    let title: String
    let idea: String
    let frames: [String]
}

struct LessonsScreen: View {
    @EnvironmentObject private var site: SiteClient
    @State private var lessons: [Lesson]?

    var body: some View {
        Loader(isReady: lessons != nil, load: { lessons = try await site.load("lessons.json") }) {
            List(lessons ?? []) { lesson in
                NavigationLink(lesson.subject) {
                    List {
                        Text(lesson.title).bold()
                        Text(lesson.idea)
                        ForEach(lesson.frames, id: \.self) { Text($0) }
                    }
                }
            }
        }
        .navigationTitle("Lessons")
    }
}

// MARK: Who is here now

struct PeopleScreen: View {
    @EnvironmentObject private var site: SiteClient
    @State private var privacyMode = "auto"

    var body: some View {
        List {
            Text("\(site.roster?.total ?? 0) here now").bold()
            if let message = site.message { Text(message) }
            ForEach(site.roster?.visitors ?? []) { visitor in
                VStack(alignment: .leading) {
                    Text("\(visitor.logo) \(visitor.label)\(visitor.isYou ? " (you)" : "")")
                    ForEach(Array(visitor.locations.enumerated()), id: \.offset) { _, place in
                        Text(place.label).font(.footnote)
                    }
                }
            }
            Picker("Show me as", selection: $privacyMode) {
                Text("My setting").tag("auto")
                Text("Anonymous").tag("anonymous")
                Text("Guest").tag("guest")
                Text("Account").tag("account")
            }
        }
        .navigationTitle("Who is here")
        .onAppear { privacyMode = site.privacyMode }
        .onChange(of: privacyMode) { _, mode in
            guard mode != site.privacyMode else { return }
            site.privacyMode = mode
            Task { await site.checkIn() }
        }
    }
}

// MARK: Account

struct AccountScreen: View {
    @EnvironmentObject private var site: SiteClient
    @State private var signInTask: Task<Void, Never>?

    var body: some View {
        List {
            Text(site.session?.name ?? "Connecting…").bold()
            if let signIn = site.signIn {
                Text("On your phone, open github.com/login/device and type:")
                Text(signIn.userCode).font(.title3.monospaced()).bold()
                Button("Cancel") { signInTask?.cancel() }
            } else if site.session?.account == true {
                Button("Sign out") { Task { await site.signOut() } }
            } else {
                Button("Sign in with GitHub") { signInTask = Task { await site.signInWithCode() } }
            }
            if let message = site.message { Text(message) }
        }
        .navigationTitle("Account")
        .onDisappear { signInTask?.cancel() }
    }
}
