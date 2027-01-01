## ADDED Requirements

### Requirement: A listener can choose before playback

A visitor SHALL be able to identify the candidate for the next Play action and change that choice without starting playback.

#### Scenario: The listener opens home

- **WHEN** the player has a valid first choice
- **THEN** the current title is readable beside or immediately associated with Play on phone and desktop
- **AND** the accessible name identifies the same choice and no playback starts

#### Scenario: The listener chooses another track

- **WHEN** a different item is selected by touch or keyboard
- **THEN** the chosen title and the list agree before Play
- **AND** selection alone initiates no audio request and no play event
- **AND** focus remains visible and an already playing title stays distinguishable

#### Scenario: There is no choice

- **WHEN** no track is available
- **THEN** the interface explains how to make a selection and does not display a false current track

### Requirement: Playback state follows confirmation

The transport SHALL reflect the current request and retain a usable choice on rejection or interruption.

#### Scenario: An attempt fails or arrives late

- **WHEN** a Play request is refused or its result arrives after a newer choice
- **THEN** the player never reports an unconfirmed or superseded track as playing
- **AND** the current choice is preserved and a failed request can be retried

#### Scenario: A visitor returns from another page

- **WHEN** the listener follows an internal link and returns
- **THEN** navigation preserves the audio owner, the confirmed title and the intended next choice
