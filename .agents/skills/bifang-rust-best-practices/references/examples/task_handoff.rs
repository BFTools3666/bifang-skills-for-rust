//! Deterministic interleavings for one tracked job and one queued writer.
//! A single coordinator owns the handles. Test channels control execution.
use std::sync::{Mutex, mpsc};
use std::thread::{self, JoinHandle};

#[derive(Default)]
struct Jobs {
    closing: bool,
    registering: usize,
    handles: Vec<JoinHandle<()>>,
}

impl Jobs {
    fn reserve(&mut self) -> bool {
        if self.closing {
            return false;
        }
        self.registering += 1;
        true
    }

    fn handoff(&mut self, handle: JoinHandle<()>) {
        self.handles.push(handle);
        self.registering -= 1;
    }

    fn close_and_check_ready(&mut self) -> bool {
        self.closing = true;
        self.registering == 0 && self.handles.iter().all(JoinHandle::is_finished)
    }

    // Consuming the coordinator prevents new jobs while we join outside any state lock.
    fn join_all(self) -> bool {
        assert!(self.closing && self.registering == 0);
        let mut success = true;
        for handle in self.handles {
            success &= handle.join().is_ok();
        }
        success
    }
}

#[test]
fn release_before_handoff_does_not_make_shutdown_succeed() {
    let mut jobs = Jobs::default();
    let (released, observed) = mpsc::channel();
    assert!(jobs.reserve());
    let handle = thread::spawn(move || released.send(()).unwrap());
    observed.recv().unwrap();
    // The writer has signalled release, but nobody has handed over its handle yet.
    assert!(!jobs.close_and_check_ready());
    assert!(!jobs.reserve());
    jobs.handoff(handle);
    assert!(jobs.join_all());
}

#[test]
fn a_busy_handle_survives_an_incomplete_wait() {
    let mut jobs = Jobs::default();
    let (release, blocked) = mpsc::channel::<()>();
    assert!(jobs.reserve());
    jobs.handoff(thread::spawn(move || blocked.recv().unwrap()));
    assert!(!jobs.close_and_check_ready());
    assert_eq!(jobs.handles.len(), 1);
    release.send(()).unwrap();
    assert!(jobs.join_all());
}

#[test]
fn recheck_identity_under_the_writer_before_the_first_effect() {
    let writer = Mutex::new(());
    let scope = Mutex::new(['A', 'B']);
    let effects = Mutex::new(Vec::new());
    let permit = writer.lock().unwrap();
    let (ready, prechecked) = mpsc::channel();
    thread::scope(|threads| {
        let queued = threads.spawn(|| {
            let requested = *scope.lock().unwrap();
            ready.send(()).unwrap();
            let _permit = writer.lock().unwrap();
            let current = scope.lock().unwrap();
            if requested != *current {
                return false;
            }
            effects.lock().unwrap().push(requested);
            true
        });
        prechecked.recv().unwrap();
        *scope.lock().unwrap() = ['A', 'C'];
        drop(permit);
        assert!(!queued.join().unwrap());
    });
    assert!(effects.lock().unwrap().is_empty());
    assert!(writer.try_lock().is_ok());
}
