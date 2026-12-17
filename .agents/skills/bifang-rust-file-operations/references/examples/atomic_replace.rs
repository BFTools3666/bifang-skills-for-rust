//! Single file in a private, trusted directory on a filesystem supporting atomic
//! rename over an existing file. All writers and recovery must use this lock.
//! The caller reserves the .lock and .pending names. Never steal stale files.
use std::fs::{self, File};
use std::io;
use std::path::Path;

pub enum Commit {
    Synced,
    VisibleButSyncFailed(io::Error),
}

pub fn replace(
    dir: &Path,
    write: impl FnOnce(&mut File) -> io::Result<()>,
    sync_dir: impl FnOnce(&Path) -> io::Result<()>,
) -> io::Result<Commit> {
    let guard = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(dir.join(".lock"))?;
    guard.try_lock()?;
    let stage = dir.join(".pending");
    let mut file = File::create_new(&stage)?;
    let ready = write(&mut file).and_then(|()| file.sync_all());
    drop(file);
    if let Err(err) = ready.and_then(|()| fs::rename(&stage, dir.join("current"))) {
        fs::remove_file(&stage)?;
        return Err(err);
    }
    Ok(match sync_dir(dir) {
        Ok(()) => Commit::Synced,
        Err(err) => Commit::VisibleButSyncFailed(err),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn interrupted_write_and_competing_writer() -> io::Result<()> {
        let root = std::env::temp_dir().join(format!("replace-test-{}", std::process::id()));
        fs::create_dir(&root)?;
        let current = root.join("current");
        fs::write(&current, "old")?;
        let write = |file: &mut File| file.write_all(b"new");
        let sync = |_: &Path| Ok(());
        let interrupted = replace(
            &root,
            |file| {
                file.write_all(b"part")?;
                assert!(replace(&root, write, sync).is_err());
                assert_eq!(fs::read(&current)?, b"old");
                Err(io::Error::other("simulated full disk"))
            },
            sync,
        );
        assert!(interrupted.is_err());
        assert_eq!(fs::read(&current)?, b"old");
        assert!(!root.join(".pending").exists());

        fs::write(root.join(".pending"), "unknown")?;
        assert!(replace(&root, write, sync).is_err());
        assert_eq!(fs::read(root.join(".pending"))?, b"unknown");
        fs::remove_file(root.join(".pending"))?;

        let result = replace(
            &root,
            write,
            |_| Err(io::ErrorKind::PermissionDenied.into()),
        )?;
        assert!(matches!(result, Commit::VisibleButSyncFailed(_)));
        assert_eq!(fs::read(&current)?, b"new");
        assert!(matches!(replace(&root, write, sync)?, Commit::Synced));

        fs::remove_file(&current)?;
        fs::create_dir(&current)?;
        assert!(replace(&root, write, sync).is_err());
        assert!(current.is_dir());
        assert!(!root.join(".pending").exists());
        fs::remove_dir_all(root)
    }
}
