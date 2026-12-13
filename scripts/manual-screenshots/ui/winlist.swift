// Prints "windowId pid x y width height" for every normal on-screen window whose owner is a VS Code
import CoreGraphics
import Foundation
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as! [[String: Any]]
for w in list {
    let owner = w[kCGWindowOwnerName as String] as? String ?? ""
    let layer = w[kCGWindowLayer as String] as? Int ?? -1
    guard layer == 0, owner.contains("Code") else { continue }
    let b = w[kCGWindowBounds as String] as! [String: Any]
    print(w[kCGWindowNumber as String]!, w[kCGWindowOwnerPID as String]!, b["X"]!, b["Y"]!, b["Width"]!, b["Height"]!)
}
