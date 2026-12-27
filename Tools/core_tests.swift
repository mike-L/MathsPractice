import Foundation
// Checks the marking code. Stroke digits below are drawn by hand in several styles, then distorted.
let styles: [Int: [[Stroke]]] = {
    func p(_ v: [Double]) -> Stroke { stride(from: 0, to: v.count, by: 2).map { CGPoint(x: v[$0], y: v[$0 + 1]) } }
    func arc(_ cx: Double, _ cy: Double, _ rx: Double, _ ry: Double, _ a: Double, _ b: Double) -> Stroke {
        (0...16).map { let t = (a + (b - a) * Double($0) / 16) * .pi / 180; return CGPoint(x: cx + rx * cos(t), y: cy + ry * sin(t)) } }
    return [
        0: [[arc(30, 50, 26, 48, -90, -450)]],
        1: [[p([30, 2, 30, 98])], [p([18, 20, 32, 2, 32, 98])]],
        2: [[arc(30, 27, 25, 25, -170, 40) + p([4, 97, 58, 97])]],
        3: [[arc(26, 26, 26, 24, -150, 90) + arc(26, 74, 30, 24, -90, 150)]],
        4: [[p([34, 2, 4, 62, 60, 62]), p([42, 30, 42, 98])], [p([10, 4, 8, 50, 52, 50]), p([50, 4, 50, 98])]],
        5: [[p([12, 4, 10, 44]) + arc(26, 68, 28, 29, -120, 140), p([12, 4, 54, 4])], [p([52, 4, 12, 4, 10, 44]) + arc(26, 68, 28, 29, -120, 140)]],
        6: [[p([44, 2, 20, 30, 6, 66]) + arc(29, 72, 24, 25, -180, -540)]],
        7: [[p([4, 4, 56, 4, 22, 98])], [p([4, 4, 56, 4, 22, 98]), p([18, 50, 52, 50])]],
        8: [[arc(30, 26, 22, 24, 90, -270) + arc(30, 74, 27, 24, -90, 270)]],
        9: [[arc(30, 28, 24, 25, 0, -360) + p([54, 28, 50, 98])]],
    ]
}()
// Seeded, so a failure can be repeated and two versions compared on the same handwriting.
struct Seeded: RandomNumberGenerator {
    var s: UInt64
    mutating func next() -> UInt64 { s &+= 0x9E3779B97F4A7C15; var z = s; z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9; z = (z ^ (z >> 27)) &* 0x94D049BB133111EB; return z ^ (z >> 31) }
}
var rng = Seeded(s: 1)
func u(_ a: Double, _ b: Double) -> Double { Double.random(in: a...b, using: &rng) }
func write(_ n: Int) -> [Stroke] {
    var out: [Stroke] = [], x = 20.0
    let size = u(0.45, 0.9)
    for ch in String(n) {
        let s = styles[ch.wholeNumberValue!]!.randomElement(using: &rng)!
        let t = u(-0.14, 0.14), sx = size * u(0.85, 1.15), sy = size * u(0.85, 1.15), w = u(0, 2.5), q = u(0, 6)
        let placed = s.map { $0.map { p -> CGPoint in
            let a = Double(p.x) * sx + w * sin(Double(p.y) / 14 + q), b = Double(p.y) * sy + w * cos(Double(p.x) / 14 + q)
            return CGPoint(x: a * cos(t) - b * sin(t), y: a * sin(t) + b * cos(t)) } }
        let r = AnswerReader.bounds(placed), dy = u(-4, 4)
        out += placed.map { $0.map { CGPoint(x: $0.x - r.minX + x, y: $0.y + 20 + dy) } }
        x += Double(r.width) + u(8, 20)
    }
    return out
}
var failures = 0
func check(_ ok: Bool, _ name: String) { print(ok ? "PASS" : "FAIL", name); if !ok { failures += 1 } }

func readMany() {
    let reader = AnswerReader()
    var right = 0, asked = 0, wrong = 0, bad: [String: Int] = [:]
    let t0 = Date()
    for a in 2...12 { for b in 1...12 { for _ in 0..<20 {
        switch reader.read(write(a * b)) {
        case .number(a * b): right += 1
        case .number(let n): wrong += 1; bad["\(a * b) read as \(n)", default: 0] += 1
        default: asked += 1
        }
    } } }
    let n = Double(right + asked + wrong)
    print(String(format: "made-up handwriting: %.1f%% right, %.1f%% ask parent, %.2f%% misread, %.1f ms each", 100 * Double(right) / n, 100 * Double(asked) / n, 100 * Double(wrong) / n, -t0.timeIntervalSinceNow * 1000 / n))
    print(bad.sorted { $0.value > $1.value }.prefix(8))
    check(Double(wrong) / n < 0.02, "under 2% misread"); check(Double(right) / n > 0.85, "over 85% read without asking")
}

if CommandLine.arguments[1] == "writing" {
    rng = Seeded(s: UInt64(CommandLine.arguments[2])!)
    readMany()
} else if CommandLine.arguments[1] == "mnist" {
    let d = CommandLine.arguments[2] + "/"
    let x = [UInt8](try! Data(contentsOf: URL(fileURLWithPath: d + "t10k-images-idx3-ubyte"))), y = [UInt8](try! Data(contentsOf: URL(fileURLWithPath: d + "t10k-labels-idx1-ubyte")))
    let net = DigitNet()
    var ok = 0
    for i in 0..<10000 { let p = net.probabilities(x[(16 + i * 784)..<(16 + (i + 1) * 784)].map { Float($0) / 255 }); if p.firstIndex(of: p.max()!)! == Int(y[8 + i]) { ok += 1 } }
    print("Swift network on MNIST test set: \(Double(ok) / 100)%"); check(ok > 9850, "network above 98.5%")
} else {
    for t in 2...12 { for _ in 0..<200 {
        let q = QuestionMaker.timesTable(t, order: .random)
        guard q.count == 15, Set(q.map(\.right)) == Set(1...12), q.allSatisfy({ $0.left == t }), zip(q, q.dropFirst()).allSatisfy({ $0 != $1 }) else { check(false, "questions \(t)"); break }
    } }
    check(true, "random question sets built")
    check((0..<200).allSatisfy { _ in
        let n = QuestionMaker.timesTable(7, order: .inOrder).map(\.right), extra = Array(n.dropFirst(12))
        return Array(n.prefix(12)) == Array(1...12) && extra.count == 3 && Set(extra).count == 3 && extra == extra.sorted() && extra[0] != 12
    }, "in order runs x1 to x12, then 3 repeats")
    let reader = AnswerReader()
    check(reader.read([]) == .blank, "empty box is blank")
    check(reader.read([[CGPoint(x: 5, y: 5), CGPoint(x: 6, y: 6)]]) == .blank, "stray dot is ignored")
    let scribble: Stroke = (0..<60).map { CGPoint(x: Double($0 * 37 % 70), y: Double($0 * 53 % 60)) }
    if case .number(let n) = reader.read([scribble]) { check(false, "scribble was marked as \(n)") } else { check(true, "scribble goes to parent") }
    // The shape that was once read as 619: a 4 whose downstroke only just touches its "L".
    let four: [Stroke] = [[CGPoint(x: 0, y: 1), CGPoint(x: 2, y: 46), CGPoint(x: 41, y: 47)], [CGPoint(x: 38, y: 0), CGPoint(x: 49, y: 95)]]
    check(AnswerReader.splitDigits(four).count == 1, "a two-stroke 4 stays one digit")
    // marks and corrections
    let q = Question(left: 7, right: 6), ink = write(42)
    var r = AnswerRecord(id: 0, question: q, appRead: 47, appWasSure: true, finishedAt: 1, strokes: ink)
    check(r.mark == .wrong, "misread is marked wrong"); r.parentRead = 42; check(r.mark == .correct && r.confidentlyMisread, "parent correction fixes the mark")
    var c = AnswerRecord(id: 0, question: q, appRead: 42, appWasSure: false, finishedAt: 1, strokes: ink)
    check(c.mark == .check, "unsure reading waits for parent"); c.parentRead = 42; check(c.mark == .correct && !c.confidentlyMisread, "parent confirms unsure reading")
    // goal and best times
    func test(_ seconds: Double, wrong: Int = 0, unsure: Int = 0, day: Double = 0, order: QuestionOrder? = .random) -> TestResult {
        TestResult(id: UUID(), date: Date(timeIntervalSince1970: day * 86400), table: 7, seconds: seconds, answers: (0..<15).map {
            AnswerRecord(id: $0, question: q, appRead: $0 < wrong ? 41 : 42, appWasSure: $0 < 15 - unsure, finishedAt: 1, strokes: ink) }, savedOrder: order)
    }
    check(test(60).goalAchieved && !test(60.01).goalAchieved, "goal is 60 seconds or less")
    check(!test(30, wrong: 1).goalAchieved, "a wrong answer misses the goal")
    var u1 = test(50, unsure: 1); check(!u1.goalAchieved, "goal waits for unsure answers")
    u1.answers[14].parentRead = 42; check(u1.goalAchieved, "goal given once parent confirms")
    check(TestResult.timeText(60.01) == "1:00.1" && TestResult.timeText(59.95) == "1:00.0" && TestResult.timeText(125.3) == "2:05.3", "times shown correctly")
    let p = TableProgress.all(from: [test(55, day: 5), test(90, day: 1), test(58, day: 3), test(20, wrong: 2, day: 2)])
    check(p == [TableProgress(table: 7, order: .random, bestSeconds: 55, goalFirstAchieved: Date(timeIntervalSince1970: 3 * 86400))], "best time and first goal date")
    let both = TableProgress.all(from: [test(40, order: .inOrder), test(80), test(75, order: nil)])
    check(both.map(\.order) == [.inOrder, .random] && both.map(\.bestSeconds) == [40, 75] && both[1].goalFirstAchieved == nil, "orders tracked separately, older tests count as random")
    let old = try! JSONSerialization.jsonObject(with: JSONEncoder().encode(test(50, order: nil))) as! [String: Any]
    let reread = try? JSONDecoder().decode(TestResult.self, from: JSONSerialization.data(withJSONObject: old))
    check(old["savedOrder"] == nil && reread?.order == .random, "tests saved by the earlier version still open")
}
print(failures == 0 ? "ALL PASSED" : "\(failures) FAILED"); exit(failures == 0 ? 0 : 1)
