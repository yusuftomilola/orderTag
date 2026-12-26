extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    token::StellarAssetClient,
    IntoVal,
};

struct Setup {
    env: Env,
    owner: Address,
    asset: Address,
    vault: Address,
}

/// Deploys a vault holding 100 units, then clears the blanket auth mock so each
/// test has to supply the authorization it relies on.
fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    let owner = Address::generate(&env);
    let asset = env
        .register_stellar_asset_contract_v2(Address::generate(&env))
        .address();
    let vault = env.register(Vault, (owner.clone(), asset.clone()));
    StellarAssetClient::new(&env, &asset).mint(&vault, &100);
    env.set_auths(&[]);
    Setup { env, owner, asset, vault }
}

fn withdraw_as(s: &Setup, signer: &Address, to: &Address, amount: i128) -> bool {
    let to: MuxedAddress = to.into();
    VaultClient::new(&s.env, &s.vault)
        .mock_auths(&[MockAuth {
            address: signer,
            invoke: &MockAuthInvoke {
                contract: &s.vault,
                fn_name: "withdraw",
                args: (to.clone(), amount).into_val(&s.env),
                sub_invokes: &[],
            },
        }])
        .try_withdraw(&to, &amount)
        .is_ok()
}

#[test]
fn stores_configuration() {
    let s = setup();
    let client = VaultClient::new(&s.env, &s.vault);
    assert_eq!(client.owner(), s.owner);
    assert_eq!(client.asset(), s.asset);
    assert_eq!(client.balance(), 100);
}

#[test]
fn owner_can_withdraw() {
    let s = setup();
    let to = Address::generate(&s.env);
    assert!(withdraw_as(&s, &s.owner, &to, 40));
    assert_eq!(VaultClient::new(&s.env, &s.vault).balance(), 60);
    assert_eq!(TokenClient::new(&s.env, &s.asset).balance(&to), 40);
}

#[test]
fn stranger_cannot_withdraw() {
    let s = setup();
    let stranger = Address::generate(&s.env);
    assert!(!withdraw_as(&s, &stranger, &stranger, 40));
    assert_eq!(VaultClient::new(&s.env, &s.vault).balance(), 100);
}

#[test]
fn rejects_invalid_amounts() {
    let s = setup();
    for amount in [0, -1, 101] {
        assert!(!withdraw_as(&s, &s.owner, &s.owner, amount));
    }
    assert_eq!(VaultClient::new(&s.env, &s.vault).balance(), 100);
}

fn recover_as(s: &Setup, signer: &Address, token: &Address, to: &Address, amount: i128) -> bool {
    let to: MuxedAddress = to.into();
    VaultClient::new(&s.env, &s.vault)
        .mock_auths(&[MockAuth {
            address: signer,
            invoke: &MockAuthInvoke {
                contract: &s.vault,
                fn_name: "recover",
                args: (token.clone(), to.clone(), amount).into_val(&s.env),
                sub_invokes: &[],
            },
        }])
        .try_recover(token, &to, &amount)
        .is_ok()
}

#[test]
fn only_owner_can_recover_other_tokens() {
    let s = setup();
    s.env.mock_all_auths();
    let other = s
        .env
        .register_stellar_asset_contract_v2(Address::generate(&s.env))
        .address();
    StellarAssetClient::new(&s.env, &other).mint(&s.vault, &50);
    s.env.set_auths(&[]);

    let stranger = Address::generate(&s.env);
    assert!(!recover_as(&s, &stranger, &other, &stranger, 50));
    assert!(!recover_as(&s, &s.owner, &other, &s.owner, 51));
    assert!(recover_as(&s, &s.owner, &other, &s.owner, 50));
    assert_eq!(TokenClient::new(&s.env, &other).balance(&s.owner), 50);
    assert_eq!(VaultClient::new(&s.env, &s.vault).balance(), 100);
}

#[test]
fn recover_refuses_the_vault_asset() {
    let s = setup();
    assert!(!recover_as(&s, &s.owner, &s.asset, &s.owner, 10));
    assert_eq!(VaultClient::new(&s.env, &s.vault).balance(), 100);
}
