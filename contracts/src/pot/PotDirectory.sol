// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

/// @notice Every jackpot adds itself here when it is created, so the app can list coins from the chain alone.
/// @dev Listing is open. Readers must check that a pot's code and its coin's tax receiver are genuine.
contract PotDirectory {
    struct Entry {
        address pot;
        address coin;
        uint64 createdAt;
    }

    Entry[] internal _entries;

    event PotListed(address indexed pot, address indexed coin);

    function list(address coin) external {
        _entries.push(Entry(msg.sender, coin, uint64(block.timestamp)));
        emit PotListed(msg.sender, coin);
    }

    function count() external view returns (uint256) {
        return _entries.length;
    }

    function page(uint256 start, uint256 size) external view returns (Entry[] memory out) {
        uint256 end = start + size;
        if (end > _entries.length) end = _entries.length;
        if (start >= end) return out;
        out = new Entry[](end - start);
        for (uint256 i = start; i < end; ++i) out[i - start] = _entries[i];
    }
}
