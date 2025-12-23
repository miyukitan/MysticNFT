// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721Enumerable} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

import {FHE, euint8, euint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title PlayerNFT
/// @notice ERC721 where each token has an encrypted "attack" stat and each player has an encrypted gold balance.
contract PlayerNFT is ERC721Enumerable, Ownable, ZamaEthereumConfig {
    uint8 public constant ATTACK_MAX = 100;
    uint32 public constant GOLD_REWARD_MAX = 100;

    uint256 private _nextTokenId = 1;

    mapping(uint256 tokenId => euint8) private _attackByTokenId;
    mapping(address player => euint32) private _goldByPlayer;
    mapping(address player => euint32) private _lastGoldRewardByPlayer;

    event PlayerMinted(address indexed player, uint256 indexed tokenId, euint8 encryptedAttack);
    event MonsterAttacked(
        address indexed player,
        uint256 indexed tokenId,
        euint32 encryptedGoldReward,
        euint32 encryptedNewGoldBalance
    );

    error NotTokenOwner(uint256 tokenId, address caller);

    constructor() ERC721("PlayerNFT", "PLAYER") Ownable(msg.sender) {}

    /// @notice Mint a new Player NFT with a random encrypted attack value in the [1, 100] range.
    function mint() external returns (uint256 tokenId) {
        tokenId = _nextTokenId++;
        _safeMint(msg.sender, tokenId);

        euint8 attack = _randomAttack();
        _attackByTokenId[tokenId] = attack;

        FHE.allowThis(attack);
        FHE.allow(attack, msg.sender);

        emit PlayerMinted(msg.sender, tokenId, attack);
    }

    /// @notice Returns the encrypted attack stat for a tokenId.
    /// @dev Access to decrypt is controlled via the FHE ACL; this view function does not depend on msg.sender.
    function getEncryptedAttack(uint256 tokenId) external view returns (euint8) {
        _requireOwned(tokenId);
        return _attackByTokenId[tokenId];
    }

    /// @notice Returns the encrypted gold balance for a player.
    /// @dev Access to decrypt is controlled via the FHE ACL; this view function does not depend on msg.sender.
    function getEncryptedGold(address player) external view returns (euint32) {
        return _goldByPlayer[player];
    }

    /// @notice Returns the last encrypted gold reward the player received from attacking a monster.
    /// @dev Access to decrypt is controlled via the FHE ACL; this view function does not depend on msg.sender.
    function getEncryptedLastGoldReward(address player) external view returns (euint32) {
        return _lastGoldRewardByPlayer[player];
    }

    /// @notice Returns all tokenIds owned by `player`.
    /// @dev This is intended for small collections and UI usage.
    function getOwnedTokenIds(address player) external view returns (uint256[] memory tokenIds) {
        uint256 count = balanceOf(player);
        tokenIds = new uint256[](count);
        for (uint256 i = 0; i < count; i++) {
            tokenIds[i] = tokenOfOwnerByIndex(player, i);
        }
    }

    /// @notice Attack a monster with a token you own to earn a random encrypted amount of gold.
    function attackMonster(uint256 tokenId) external {
        if (ownerOf(tokenId) != msg.sender) {
            revert NotTokenOwner(tokenId, msg.sender);
        }

        euint32 reward = _randomGoldReward();

        _goldByPlayer[msg.sender] = FHE.add(_goldByPlayer[msg.sender], reward);
        _lastGoldRewardByPlayer[msg.sender] = reward;

        FHE.allowThis(_goldByPlayer[msg.sender]);
        FHE.allow(_goldByPlayer[msg.sender], msg.sender);

        FHE.allowThis(_lastGoldRewardByPlayer[msg.sender]);
        FHE.allow(_lastGoldRewardByPlayer[msg.sender], msg.sender);

        emit MonsterAttacked(msg.sender, tokenId, reward, _goldByPlayer[msg.sender]);
    }

    function _randomAttack() internal returns (euint8) {
        euint8 randomU8 = FHE.randEuint8();
        euint8 bounded = FHE.rem(randomU8, ATTACK_MAX);
        return FHE.add(bounded, FHE.asEuint8(1));
    }

    function _randomGoldReward() internal returns (euint32) {
        euint32 randomU32 = FHE.randEuint32();
        euint32 bounded = FHE.rem(randomU32, GOLD_REWARD_MAX);
        return FHE.add(bounded, FHE.asEuint32(1));
    }

    function _refreshAttackCiphertext(uint256 tokenId, address newOwner) internal {
        euint8 currentAttack = _attackByTokenId[tokenId];
        euint8 refreshedAttack = FHE.add(currentAttack, FHE.asEuint8(0));
        _attackByTokenId[tokenId] = refreshedAttack;

        FHE.allowThis(refreshedAttack);
        FHE.allow(refreshedAttack, newOwner);
    }

    function _update(address to, uint256 tokenId, address auth) internal override(ERC721Enumerable) returns (address) {
        address from = super._update(to, tokenId, auth);

        // If this is a transfer (not mint/burn), refresh the ciphertext so only the new owner can decrypt it.
        if (from != address(0) && to != address(0)) {
            _refreshAttackCiphertext(tokenId, to);
        }

        return from;
    }
}
