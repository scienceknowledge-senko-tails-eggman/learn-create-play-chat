/*
 * What it does: Lets Pip play the site's current subject quizzes on a watch or TV.
 * Branch: main
 * Connects to: PipCompanion.swift and ../Shared/AppLinks.swift
 */
import SwiftUI

private struct Question: Decodable {
    let subject: String
    let prompt: String
    let choices: [[String]]
    let correct: Int
}

struct PipQuiz: View {
    let outfit: Int
    @State private var questions: [Question] = []
    @State private var index = 0
    @State private var answer: Int?
    @State private var failed = false

    var body: some View {
        ScrollView {
            if questions.indices.contains(index) {
                questionView(questions[index])
            } else if failed {
                Button(t("Try again")) { Task { await load() } }
            } else {
                ProgressView(t("Loading…"))
            }
        }
        .task { if questions.isEmpty { await load() } }
    }

    private func questionView(_ question: Question) -> some View {
        let pose = answer == question.correct ? "cheer" : "wave"
        return VStack {
            Image("watch-pip-\(outfit)-\(pose)").resizable().interpolation(.none)
                .frame(width: 64, height: 64).accessibilityHidden(true)
            Text(t(question.subject)).bold()
            Text(t(question.prompt))
            if let answer {
                Text(answer == question.correct ? t("★ High five!") : t("Try another answer"))
                Text(t(question.choices[answer][1]))
            }
            ForEach(question.choices.indices, id: \.self) { choice in
                Button(t(question.choices[choice][0])) { answer = choice }
            }
            Button(t("Next")) {
                answer = nil
                index = (index + 1) % questions.count
            }
        }.padding()
    }

    private func load() async {
        failed = false
        do {
            let url = AppLinks.siteBaseURL.appendingPathComponent("lessons.json")
            let (data, _) = try await URLSession.shared.data(from: url)
            let lessons = try JSONDecoder().decode([Question].self, from: data)
            questions = lessons.filter { lesson in
                lesson.choices.indices.contains(lesson.correct) && lesson.choices.allSatisfy { $0.count >= 2 }
            }.shuffled()
            failed = questions.isEmpty
        } catch {
            failed = true
        }
    }
}
