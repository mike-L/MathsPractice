import Foundation

struct Question: Codable, Equatable {
    let left: Int
    let right: Int
    var text: String { "\(left) × \(right) =" }
    var answer: Int { left * right }
}

enum QuestionOrder: String, Codable, CaseIterable {
    case inOrder, random
    var name: String { self == .inOrder ? "In order" : "Random order" }
}

enum QuestionMaker {
    /// 15 questions: every fact from ×1 to ×12 once, plus 3 different repeats.
    /// In order: ×1 to ×12, then the repeats from smallest to largest.
    /// Random: shuffled so the same question never appears twice in a row.
    static func timesTable(_ table: Int, order: QuestionOrder) -> [Question] {
        let facts = (1...12).map { Question(left: table, right: $0) }
        let repeats = facts.shuffled().prefix(3).sorted { $0.right < $1.right }
        if order == .inOrder { return facts + repeats }
        while true {
            let mixed = (facts + repeats).shuffled()
            if zip(mixed, mixed.dropFirst()).allSatisfy({ $0 != $1 }) { return mixed }
        }
    }
}
