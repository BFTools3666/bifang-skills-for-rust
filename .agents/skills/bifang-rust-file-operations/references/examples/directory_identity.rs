//! These inputs are already approved for traversal. A key is not a permission.
use std::collections::BTreeSet;
use std::path::Path;

#[test]
fn equivalent_roots_and_distinct_parents() -> std::io::Result<()> {
    let root = std::env::current_dir()?;
    let a = root.join("a/data");
    let b = root.join("b/data");
    std::fs::create_dir_all(&a)?;
    std::fs::create_dir_all(&b)?;
    let alias = a.canonicalize()?;
    let keys = [
        Path::new("a/data"),
        a.as_path(),
        alias.as_path(),
        b.as_path(),
    ]
    .into_iter()
    .map(Path::canonicalize)
    .collect::<std::io::Result<BTreeSet<_>>>()?;
    assert_eq!(keys.len(), 2);
    assert!(keys.contains(&alias));
    assert!(keys.contains(&b.canonicalize()?));
    assert_eq!(
        root.join("missing").canonicalize().unwrap_err().kind(),
        std::io::ErrorKind::NotFound
    );
    Ok(())
}

#[cfg(windows)]
#[test]
fn extended_paths_keep_their_namespace() {
    use std::path::{Component, Prefix};
    let prefix = |path: &'static str| match Path::new(path).components().next() {
        Some(Component::Prefix(p)) => p.kind(),
        _ => panic!("expected a Windows namespace"),
    };
    assert_eq!(prefix(r"C:\data"), Prefix::Disk(b'C'));
    assert_eq!(prefix(r"\\?\C:\data"), Prefix::VerbatimDisk(b'C'));
    assert!(matches!(prefix(r"\\host\share\data"), Prefix::UNC(..)));
    assert!(matches!(
        prefix(r"\\?\UNC\host\share\data"),
        Prefix::VerbatimUNC(..)
    ));
    assert!(matches!(prefix(r"\\.\COM1"), Prefix::DeviceNS(_)));
    for name in [r"\\?\C:\data.", r"\\?\C:\data "] {
        assert_ne!(Path::new(name).file_name().unwrap(), "data");
    }
}
