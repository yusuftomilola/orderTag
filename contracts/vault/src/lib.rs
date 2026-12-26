#![no_std]
//! A merchant's receiving vault.
//!
//! Customers pay by calling the asset contract's `transfer` with this contract's
//! muxed (`W...`) address as the destination. That transfer never calls into the
//! vault, so there is no deposit function here. All orders share one balance.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, Address, Env, MuxedAddress,
};

const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_THRESHOLD: u32 = 30 * DAY_IN_LEDGERS;
const TTL_EXTEND_TO: u32 = 90 * DAY_IN_LEDGERS;

#[contracttype]
enum DataKey {
    Owner,
    Asset,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum VaultError {
    InvalidAmount = 1,
    InsufficientBalance = 2,
    UseWithdraw = 3,
}

#[contractevent]
pub struct Withdraw {
    #[topic]
    pub to: Address,
    pub amount: i128,
}

/// Emitted when a token other than the vault's asset is taken out.
#[contractevent]
pub struct Recover {
    #[topic]
    pub token: Address,
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contract]
pub struct Vault;

#[contractimpl]
impl Vault {
    /// `owner` must sign the deployment, so a vault cannot be created in the
    /// name of a wallet that did not agree to it.
    pub fn __constructor(env: Env, owner: Address, asset: Address) {
        owner.require_auth();
        env.storage().instance().set(&DataKey::Owner, &owner);
        env.storage().instance().set(&DataKey::Asset, &asset);
    }

    /// Moves the vault's asset out. Only the owner can authorize this.
    pub fn withdraw(env: Env, to: MuxedAddress, amount: i128) {
        let asset = Self::asset(env.clone());
        Self::send(&env, &asset, &to, amount);
        Withdraw {
            to: to.address(),
            amount,
        }
        .publish(&env);
    }

    /// Moves out any other token, such as one a customer sent by mistake. Only
    /// the owner can authorize this.
    pub fn recover(env: Env, token: Address, to: MuxedAddress, amount: i128) {
        // Keeps every movement of the vault's asset visible as a `Withdraw`.
        if token == Self::asset(env.clone()) {
            panic_with_error!(&env, VaultError::UseWithdraw);
        }
        Self::send(&env, &token, &to, amount);
        Recover {
            token,
            to: to.address(),
            amount,
        }
        .publish(&env);
    }

    pub fn balance(env: Env) -> i128 {
        let asset = Self::asset(env.clone());
        TokenClient::new(&env, &asset).balance(&env.current_contract_address())
    }

    pub fn owner(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Owner).unwrap()
    }

    pub fn asset(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Asset).unwrap()
    }
}

impl Vault {
    fn send(env: &Env, token: &Address, to: &MuxedAddress, amount: i128) {
        Self::owner(env.clone()).require_auth();
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);

        let client = TokenClient::new(env, token);
        let vault = env.current_contract_address();
        if amount <= 0 {
            panic_with_error!(env, VaultError::InvalidAmount);
        }
        if amount > client.balance(&vault) {
            panic_with_error!(env, VaultError::InsufficientBalance);
        }
        client.transfer(&vault, to, &amount);
    }
}

#[cfg(test)]
mod test;
