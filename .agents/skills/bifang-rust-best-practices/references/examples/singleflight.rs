//! A request owns one round. A dropped receiver never holds the round open.
use std::collections::{HashMap, hash_map::Entry};
use std::sync::{Arc, Mutex, mpsc};

#[derive(Default)]
struct Round {
    id: Arc<()>,
    waiters: Vec<mpsc::Sender<u8>>,
}

type Slots = Mutex<HashMap<&'static str, Round>>;

struct Owner<'a> {
    slots: &'a Slots,
    key: &'static str,
    id: Arc<()>,
}

fn join<'a>(slots: &'a Slots, key: &'static str) -> Result<Owner<'a>, mpsc::Receiver<u8>> {
    match slots.lock().unwrap().entry(key) {
        Entry::Vacant(entry) => {
            let id = entry.insert(Round::default()).id.clone();
            Ok(Owner { slots, key, id })
        }
        Entry::Occupied(mut entry) => {
            let (tx, rx) = mpsc::channel();
            entry.get_mut().waiters.push(tx);
            Err(rx)
        }
    }
}

impl Owner<'_> {
    fn detach(&self) -> Option<Round> {
        let mut slots = self.slots.lock().unwrap_or_else(|e| e.into_inner());
        if Arc::ptr_eq(&slots.get(self.key)?.id, &self.id) {
            return slots.remove(self.key);
        }
        None
    }

    fn publish(self, value: u8) {
        if let Some(round) = self.detach() {
            for tx in round.waiters {
                let _ = tx.send(value);
            }
        }
    }
}

impl Drop for Owner<'_> {
    fn drop(&mut self) {
        self.detach();
    }
}

#[test]
fn drop_wakes_waiters_and_allows_retry() {
    let slots = Slots::default();
    let first = join(&slots, "k").unwrap();
    let waiter = join(&slots, "k").err().unwrap();
    drop(first);
    assert_eq!(waiter.try_recv(), Err(mpsc::TryRecvError::Disconnected));

    let retry = join(&slots, "k").unwrap();
    let next = join(&slots, "k").err().unwrap();
    retry.publish(7);
    assert_eq!(next.try_recv(), Ok(7));
    assert!(slots.lock().unwrap().is_empty());
}

#[test]
fn an_abandoned_waiter_does_not_cancel_its_peers() {
    let slots = Slots::default();
    let owner = join(&slots, "k").unwrap();
    let abandoned = join(&slots, "k").err().unwrap();
    let active = join(&slots, "k").err().unwrap();
    drop(abandoned);
    owner.publish(5);
    assert_eq!(active.try_recv(), Ok(5));
    assert!(slots.lock().unwrap().is_empty());
}

#[test]
fn old_guard_does_not_remove_a_new_round() {
    let slots = Slots::default();
    let old = join(&slots, "k").unwrap();
    drop(old.detach());
    let current = join(&slots, "k").unwrap();
    let waiter = join(&slots, "k").err().unwrap();
    drop(old);
    current.publish(9);
    assert_eq!(waiter.try_recv(), Ok(9));
}
