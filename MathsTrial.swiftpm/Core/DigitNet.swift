import Accelerate
import Foundation

/// Small convolutional network that reads one 28×28 digit image (ink = 1, paper = 0).
final class DigitNet {
    private static let sizes = [300, 12, 7200, 24, 36864, 96, 960, 10]
    private let t: [[Float]]

    init() {
        let bytes = [UInt8](Data(base64Encoded: DigitWeights.base64)!)
        var start = 0
        var tensors: [[Float]] = []
        for (size, scale) in zip(Self.sizes, DigitWeights.scales) {
            tensors.append(bytes[start..<start + size].map { Float(Int8(bitPattern: $0)) * scale })
            start += size
        }
        t = tensors
    }

    func probabilities(_ image: [Float]) -> [Float] {
        let a = pool(conv(image, channels: 1, side: 28, weights: t[0], bias: t[1]), channels: 12, side: 24)
        let b = pool(conv(a, channels: 12, side: 12, weights: t[2], bias: t[3]), channels: 24, side: 8)
        let h = dense(b, weights: t[4], bias: t[5]).map { max(0, $0) }
        let o = dense(h, weights: t[6], bias: t[7])
        let top = o.max()!
        let e = o.map { exp($0 - top) }
        let sum = e.reduce(0, +)
        return e.map { $0 / sum }
    }

    private func dense(_ x: [Float], weights: [Float], bias: [Float]) -> [Float] {
        multiply(weights, rows: bias.count, inner: x.count, x, columns: 1, bias: bias)
    }

    /// 5×5 convolution written as one matrix multiply, so it stays fast in debug builds.
    private func conv(_ x: [Float], channels: Int, side: Int, weights: [Float], bias: [Float]) -> [Float] {
        let out = side - 4
        var patches: [Float] = []
        patches.reserveCapacity(channels * 25 * out * out)
        for c in 0..<channels {
            for k in 0..<25 {
                for y in 0..<out {
                    let s = c * side * side + (y + k / 5) * side + k % 5
                    patches.append(contentsOf: x[s..<s + out])
                }
            }
        }
        return multiply(weights, rows: bias.count, inner: channels * 25, patches, columns: out * out, bias: bias)
    }

    private func multiply(_ a: [Float], rows: Int, inner: Int, _ b: [Float], columns: Int, bias: [Float]) -> [Float] {
        var r = [Float](repeating: 0, count: rows * columns)
        vDSP_mmul(a, 1, b, 1, &r, 1, vDSP_Length(rows), vDSP_Length(columns), vDSP_Length(inner))
        for i in 0..<rows { for j in 0..<columns { r[i * columns + j] += bias[i] } }
        return r
    }

    /// ReLU then 2×2 max pool.
    private func pool(_ x: [Float], channels: Int, side: Int) -> [Float] {
        let m = side / 2
        var r = [Float](repeating: 0, count: channels * m * m)
        for c in 0..<channels {
            for y in 0..<m {
                for z in 0..<m {
                    let i = (c * side + 2 * y) * side + 2 * z
                    r[(c * m + y) * m + z] = max(0, x[i], x[i + 1], x[i + side], x[i + side + 1])
                }
            }
        }
        return r
    }
}
