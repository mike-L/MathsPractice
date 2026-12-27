import CoreGraphics
import Foundation

struct AnswerRecord: Codable, Identifiable {
    enum Mark: String, Codable { case correct, wrong, blank, check }

    let id: Int
    let question: Question
    /// What the app thought was written. nil when it could not tell.
    let appRead: Int?
    /// True when the app was confident enough to mark it without a parent.
    let appWasSure: Bool
    /// Seconds from the start until the last pencil stroke for this answer.
    let finishedAt: Double?
    /// Raw handwriting, kept so recognition can be improved later.
    let strokes: [Stroke]
    /// What a parent says was really written. nil until corrected.
    var parentRead: Int?

    var isBlank: Bool { strokes.isEmpty }

    var mark: Mark {
        if isBlank { return .blank }
        if let parentRead { return parentRead == question.answer ? .correct : .wrong }
        guard appWasSure, let appRead else { return .check }
        return appRead == question.answer ? .correct : .wrong
    }

    /// The app was confident but a parent said it was mistaken: the error that matters most.
    var confidentlyMisread: Bool { appWasSure && parentRead != nil && parentRead != appRead }
}

struct TestResult: Codable, Identifiable {
    /// The goal: every answer right within this many seconds.
    static let goalSeconds = 60.0

    let id: UUID
    let date: Date
    let table: Int
    let seconds: Double
    var answers: [AnswerRecord]
    /// Set once a parent has looked over every reading.
    var checked = false
    /// nil in tests saved before the order could be chosen; those were all random.
    var savedOrder: QuestionOrder?

    var order: QuestionOrder { savedOrder ?? .random }
    var title: String { "\(table) × table, \(order.name.lowercased())" }

    var score: Int { answers.filter { $0.mark == .correct }.count }
    var needsCheck: Int { answers.filter { $0.mark == .check }.count }
    var allCorrect: Bool { !answers.isEmpty && score == answers.count }
    var goalAchieved: Bool { allCorrect && seconds <= Self.goalSeconds }
    var timeText: String { Self.timeText(seconds) }

    /// Rounded up to a tenth, so a time just over the goal never shows as 1:00.0.
    static func timeText(_ seconds: Double) -> String {
        let tenths = Int((seconds * 10).rounded(.up))
        return String(format: "%d:%02d.%d", tenths / 600, tenths / 10 % 60, tenths % 10)
    }
}

/// Progress on one times table in one order. Only tests with every answer right count towards the best time.
struct TableProgress: Identifiable, Equatable {
    let table: Int
    let order: QuestionOrder
    let bestSeconds: Double?
    let goalFirstAchieved: Date?
    var id: String { "\(table)-\(order.rawValue)" }
    var title: String { "\(table) × table, \(order.name.lowercased())" }

    static func all(from results: [TestResult]) -> [TableProgress] {
        Dictionary(grouping: results) { "\($0.table)-\($0.order.rawValue)" }.values.map { tests in
            TableProgress(table: tests[0].table, order: tests[0].order,
                          bestSeconds: tests.filter(\.allCorrect).map(\.seconds).min(),
                          goalFirstAchieved: tests.filter(\.goalAchieved).map(\.date).min())
        }
        .sorted { ($0.table, $0.order.rawValue) < ($1.table, $1.order.rawValue) }
    }
}

/// How well the handwriting reading did, over all tests a parent has checked.
struct ReadingStats: Equatable {
    var written = 0, readCorrectly = 0, askedParent = 0, misread = 0

    init(_ results: [TestResult]) {
        for a in results.filter(\.checked).flatMap(\.answers) where !a.isBlank {
            written += 1
            if a.confidentlyMisread { misread += 1 } else if a.appWasSure { readCorrectly += 1 } else { askedParent += 1 }
        }
    }
}
