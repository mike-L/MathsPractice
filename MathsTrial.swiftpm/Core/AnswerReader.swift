import CoreGraphics
import Foundation

typealias Stroke = [CGPoint]

enum Reading: Equatable {
    case blank
    case number(Int)
    case unclear(guess: Int?)
}

/// Turns the pencil strokes from one answer box into a number.
/// It is never told the expected answer, so it cannot be biased towards it.
final class AnswerReader {
    /// Below this average confidence an answer goes to the parent instead of being marked.
    static let minimumConfidence: Float = 0.85
    private let net = DigitNet()

    func read(_ strokes: [Stroke]) -> Reading {
        let digits = Self.splitDigits(strokes)
        if digits.isEmpty { return .blank }
        if digits.count > 4 { return .unclear(guess: nil) }
        var value = 0
        var sure = true
        for digit in digits {
            let r = readDigit(digit)
            value = value * 10 + r.digit
            sure = sure && r.sure
        }
        // A digit much shorter than its neighbour is probably a piece of a badly split digit.
        let heights = digits.map { Self.bounds($0).height }
        if heights.min()! < 0.55 * heights.max()! { sure = false }
        if digits.count > 1 && value < Int(pow(10, Double(digits.count - 1))) { sure = false }
        return sure ? .number(value) : .unclear(guess: value)
    }

    func readDigit(_ strokes: [Stroke]) -> (digit: Int, sure: Bool) {
        let box = Self.bounds(strokes)
        var sum = [Float](repeating: 0, count: 10)
        var votes = Set<Int>()
        for (radius, degrees) in [(1.1, 0.0), (1.5, 0.0), (1.2, 8.0), (1.2, -8.0)] {
            let p = net.probabilities(Self.rasterise(strokes, radius: radius, degrees: degrees))
            votes.insert(p.firstIndex(of: p.max()!)!)
            for i in 0..<10 { sum[i] += p[i] / 4 }
        }
        let best = sum.firstIndex(of: sum.max()!)!
        let joined = box.width > box.height * 1.4   // probably two digits written as one
        return (best, votes.count == 1 && sum[best] >= Self.minimumConfidence && !joined)
    }

    // MARK: Splitting strokes into digits

    static func bounds(_ strokes: [Stroke]) -> CGRect {
        let p = strokes.joined()
        guard let f = p.first else { return .null }
        var (x0, y0, x1, y1) = (f.x, f.y, f.x, f.y)
        for q in p { x0 = min(x0, q.x); x1 = max(x1, q.x); y0 = min(y0, q.y); y1 = max(y1, q.y) }
        return CGRect(x: x0, y: y0, width: x1 - x0, height: y1 - y0)
    }

    static func splitDigits(_ strokes: [Stroke]) -> [[Stroke]] {
        // Ignore stray dots from the Pencil resting on the glass.
        var groups = strokes.filter { let b = bounds([$0]); return max(b.width, b.height) >= 6 }.map { [$0] }

        let reach = max(3, 0.06 * (groups.map { bounds($0).height }.max() ?? 0))

        // Strokes that sit above/below each other, or touch, belong to the same digit (4, 5, crossed 7).
        func overlaps(_ a: [Stroke], _ b: [Stroke]) -> Bool {
            let p = bounds(a), q = bounds(b)
            let pw = max(p.width, 4), qw = max(q.width, 4)
            let shared = min(p.midX + pw / 2, q.midX + qw / 2) - max(p.midX - pw / 2, q.midX - qw / 2)
            return shared > 0.35 * min(pw, qw) || touching(a, b, within: reach)
        }
        var merged = true
        while merged {
            merged = false
            search: for i in groups.indices {
                for j in groups.indices where j > i && overlaps(groups[i], groups[j]) {
                    groups[i] += groups.remove(at: j)
                    merged = true
                    break search
                }
            }
        }

        // A lone flat bar is the top of a 5 or the cross of a 7: join it to its nearest digit.
        let tallest = groups.map { bounds($0).height }.max() ?? 0
        while groups.count > 1, let i = groups.firstIndex(where: {
            let b = bounds($0); return b.height < 0.25 * tallest && b.width > b.height
        }) {
            let bar = groups.remove(at: i), b = bounds(bar)
            func gap(_ g: [Stroke]) -> CGFloat { let q = bounds(g); return max(q.minX - b.maxX, b.minX - q.maxX) }
            let near = groups.indices.min { gap(groups[$0]) < gap(groups[$1]) }!
            groups[near] += bar
        }
        return groups.sorted { bounds($0).midX < bounds($1).midX }
    }

    private static func touching(_ a: [Stroke], _ b: [Stroke], within reach: CGFloat) -> Bool {
        guard bounds(a).insetBy(dx: -reach, dy: -reach).intersects(bounds(b).insetBy(dx: -0.5, dy: -0.5)) else { return false }
        let p = a.flatMap(filled), q = b.flatMap(filled)
        return p.contains { m in q.contains { n in abs(m.x - n.x) <= reach && hypot(m.x - n.x, m.y - n.y) <= reach } }
    }

    /// Adds points so that neighbours are at most 2 apart.
    private static func filled(_ s: Stroke) -> Stroke {
        guard let first = s.first else { return s }
        var out = [first]
        for (a, b) in zip(s, s.dropFirst()) {
            let n = max(1, Int((hypot(b.x - a.x, b.y - a.y) / 2).rounded(.up)))
            for i in 1...n { let t = CGFloat(i) / CGFloat(n); out.append(CGPoint(x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t)) }
        }
        return out
    }

    // MARK: Drawing a digit the way the network was trained to see it

    /// Longest side scaled to about 20 px, then centred by weight in a 28×28 image.
    static func rasterise(_ strokes: [Stroke], radius: Double, degrees: Double) -> [Float] {
        let c = cos(degrees * .pi / 180), s = sin(degrees * .pi / 180)
        let turned = strokes.map { $0.map { CGPoint(x: c * $0.x - s * $0.y, y: s * $0.x + c * $0.y) } }
        let b = bounds(turned)
        let scale = (20 - 2 * radius) / Double(max(b.width, b.height, 1))
        let fitted = turned.map { $0.map { CGPoint(x: ($0.x - b.midX) * scale + 13.5, y: ($0.y - b.midY) * scale + 13.5) } }
        let first = draw(fitted, radius: radius, dx: 0, dy: 0)
        var (m, mx, my) = (0.0, 0.0, 0.0)
        for i in 0..<784 { let v = Double(first[i]); m += v; mx += v * Double(i % 28); my += v * Double(i / 28) }
        guard m > 0 else { return first }
        return draw(fitted, radius: radius, dx: 13.5 - mx / m, dy: 13.5 - my / m)
    }

    private static func draw(_ strokes: [Stroke], radius: Double, dx: Double, dy: Double) -> [Float] {
        var image = [Float](repeating: 0, count: 784)
        for stroke in strokes {
            for i in stroke.indices {
                let a = stroke[max(0, i - 1)], b = stroke[i]
                let (ax, ay, bx, by) = (Double(a.x) + dx, Double(a.y) + dy, Double(b.x) + dx, Double(b.y) + dy)
                let (vx, vy) = (bx - ax, by - ay)
                let length = vx * vx + vy * vy, reach = radius + 1
                let x0 = max(0, Int(min(ax, bx) - reach)), x1 = min(27, Int(max(ax, bx) + reach))
                let y0 = max(0, Int(min(ay, by) - reach)), y1 = min(27, Int(max(ay, by) + reach))
                guard x0 <= x1, y0 <= y1 else { continue }
                for y in y0...y1 {
                    for x in x0...x1 {
                        let (px, py) = (Double(x) - ax, Double(y) - ay)
                        let t = length > 0 ? min(1, max(0, (px * vx + py * vy) / length)) : 0
                        let d = hypot(px - t * vx, py - t * vy)
                        image[y * 28 + x] = max(image[y * 28 + x], Float(min(1, max(0, radius + 0.5 - d))))
                    }
                }
            }
        }
        return image
    }
}
