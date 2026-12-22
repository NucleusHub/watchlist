import NucleusUI
import SwiftUI
import UIKit

extension View {
    /// On every pushed page: swiping right goes back from anywhere, whatever scrolls sideways there.
    /// iOS 26's own swipe from anywhere never starts on pages that hide the navigation bar.
    func swipeBackAnywhere(_ swipe: SwipeBack) -> some View { background(Hook(swipe: swipe).frame(width: 0, height: 0)) }
}

private struct Hook: UIViewControllerRepresentable {
    let swipe: SwipeBack

    func makeUIViewController(context: Context) -> Controller {
        let controller = Controller()
        controller.swipe = swipe
        return controller
    }

    func updateUIViewController(_ controller: Controller, context: Context) {}

    final class Controller: UIViewController {
        var swipe: SwipeBack?

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            if let navigationController { swipe?.install(on: navigationController) }
        }
    }
}

/// One per navigation stack, shared by its pages.
final class SwipeBack: NSObject, UIGestureRecognizerDelegate {
    var back: () -> Void = {}
    private weak var nav: UINavigationController?

    func install(on nav: UINavigationController) {
        guard self.nav !== nav else { return }
        self.nav = nav
        let pan = UIPanGestureRecognizer(target: self, action: #selector(panned))
        pan.delegate = self
        pan.maximumNumberOfTouches = 1
        nav.view.addGestureRecognizer(pan)
        nav.interactivePopGestureRecognizer?.delegate = self
        if #available(iOS 26, *) { nav.interactiveContentPopGestureRecognizer?.isEnabled = false }
    }

    @objc private func panned(_ pan: UIPanGestureRecognizer) {
        guard pan.state == .ended, let view = pan.view else { return }
        let moved = pan.translation(in: view).x
        if moved > 80 || (moved > 30 && pan.velocity(in: view).x > 500) { back() }
    }

    func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
        guard let nav, nav.viewControllers.count > 1, nav.transitionCoordinator == nil else { return false }
        if recognizer === nav.interactivePopGestureRecognizer { return true }
        guard let pan = recognizer as? UIPanGestureRecognizer, let view = pan.view else { return false }
        let v = pan.velocity(in: view)
        guard v.x > 0, v.x > abs(v.y) * 1.2 else { return false }
        // A slider is dragged, and a strip scrolls back to its start first.
        let start = CGPoint(x: pan.location(in: view).x - pan.translation(in: view).x, y: pan.location(in: view).y)
        for hit in sequence(first: view.hitTest(start, with: nil), next: { $0?.superview }) {
            guard let hit else { break }
            if hit is UISlider { return false }
            if let scroll = hit as? UIScrollView, scroll.isSideways, !scroll.isAtStart { return false }
        }
        return true
    }

    /// Everything else waits: for the edge swipe always, for the one from anywhere unless a strip has somewhere to scroll back to.
    func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
        guard let nav, nav.viewControllers.count > 1, other is UIPanGestureRecognizer else { return false }
        if recognizer === nav.interactivePopGestureRecognizer { return true }
        if other === nav.interactivePopGestureRecognizer || other is NucleusSwipeActionPan { return false }
        guard let scroll = other.view as? UIScrollView, other === scroll.panGestureRecognizer else { return true }
        return !scroll.isSideways || scroll.isAtStart
    }

    /// A row's own swipe actions come before going back, except from the edge.
    func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldRequireFailureOf other: UIGestureRecognizer) -> Bool {
        guard recognizer !== nav?.interactivePopGestureRecognizer else { return false }
        return other === nav?.interactivePopGestureRecognizer || other is NucleusSwipeActionPan
    }
}

private extension UIScrollView {
    var isSideways: Bool { contentSize.width > bounds.width + 1 }
    var isAtStart: Bool { contentOffset.x <= -adjustedContentInset.left + 1 }
}
